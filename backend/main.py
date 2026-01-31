from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from openai import OpenAI
import io
from sentence_transformers import SentenceTransformer
import faiss
import numpy as np
import pickle
import os


# Import libraries with MiMo auto-install fallback 
try:
    import PyPDF2
except ImportError:
    import subprocess
    subprocess.check_call(["pip", "install", "PyPDF2"])
    import PyPDF2

try:
    import docx
except ImportError:
    import subprocess
    subprocess.check_call(["pip", "install", "python-docx"])
    import docx

try:
    import pandas as pd
except ImportError:
    import subprocess
    subprocess.check_call(["pip", "install", "pandas", "openpyxl"])
    import pandas as pd

try:
    from PIL import Image
    import pytesseract
except ImportError:
    import subprocess
    subprocess.check_call(["pip", "install", "Pillow", "pytesseract"])
    from PIL import Image
    import pytesseract

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

client = OpenAI(
    base_url="https://openrouter.ai/api/v1",
    api_key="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",
)

# Initialize embedding model
embedding_model = SentenceTransformer('all-MiniLM-L6-v2')

# Global storage
conversation_history = []
file_chunks = []
file_embeddings = None
faiss_index = None
file_uploaded = False
uploaded_filename = ""

class ChatRequest(BaseModel):
    message: str

def extract_text_from_pdf(file_bytes):
    """Extract text from PDF file"""
    pdf_reader = PyPDF2.PdfReader(io.BytesIO(file_bytes))
    text = ""
    for page in pdf_reader.pages:
        text += page.extract_text() + "\n"
    return text

def extract_text_from_docx(file_bytes):
    """Extract text from DOCX file"""
    doc = docx.Document(io.BytesIO(file_bytes))
    text = ""
    for paragraph in doc.paragraphs:
        text += paragraph.text + "\n"
    return text

def extract_text_from_txt(file_bytes):
    """Extract text from TXT file"""
    return file_bytes.decode('utf-8', errors='ignore')

def extract_text_from_csv(file_bytes):
    """Extract text from CSV file"""
    df = pd.read_csv(io.BytesIO(file_bytes))
    # Convert dataframe to readable text free format
    text = "CSV Data:\n\n"
    text += df.to_string(index=False)
    return text

def extract_text_from_xlsx(file_bytes):
    """Extract text from XLSX file"""
    df = pd.read_excel(io.BytesIO(file_bytes))
    # Convert dataframe to readable text format
    text = "Excel Data:\n\n"
    text += df.to_string(index=False)
    return text

def extract_text_from_image(file_bytes):
    """Extract text from image using OCR"""
    try:
        image = Image.open(io.BytesIO(file_bytes))
        text = pytesseract.image_to_string(image)
        return text
    except Exception as e:
        return f"Error extracting text from image: {str(e)}\nNote: Make sure Tesseract OCR is installed on your system."

def extract_text_from_file(file_bytes, filename):
    """Extract text based on file type"""
    extension = filename.lower().split('.')[-1]
    
    extractors = {
        'pdf': extract_text_from_pdf,
        'docx': extract_text_from_docx,
        'doc': extract_text_from_docx,
        'txt': extract_text_from_txt,
        'csv': extract_text_from_csv,
        'xlsx': extract_text_from_xlsx,
        'xls': extract_text_from_xlsx,
        'png': extract_text_from_image,
        'jpg': extract_text_from_image,
        'jpeg': extract_text_from_image,
        'bmp': extract_text_from_image,
        'tiff': extract_text_from_image,
    }
    
    extractor = extractors.get(extension)
    if not extractor:
        raise ValueError(f"Unsupported file type: {extension}")
    
    return extractor(file_bytes)

def chunk_text(text, chunk_size=500, overlap=100):
    """Split text into overlapping chunks"""
    words = text.split()
    chunks = []
    
    for i in range(0, len(words), chunk_size - overlap):
        chunk = " ".join(words[i:i + chunk_size])
        if chunk.strip():
            chunks.append(chunk)
    
    return chunks

def create_embeddings(chunks):
    """Create embeddings for text chunks"""
    embeddings = embedding_model.encode(chunks)
    return embeddings

def build_faiss_index(embeddings):
    """Build FAISS index for similarity search"""
    dimension = embeddings.shape[1]
    index = faiss.IndexFlatL2(dimension)
    index.add(embeddings.astype('float32'))
    return index

def retrieve_relevant_chunks(query, top_k=3):
    """Retrieve most relevant chunks for a query"""
    global faiss_index, file_chunks
    
    if faiss_index is None or not file_chunks:
        return []
    
    query_embedding = embedding_model.encode([query])
    distances, indices = faiss_index.search(query_embedding.astype('float32'), top_k)
    
    relevant_chunks = [file_chunks[i] for i in indices[0]]
    return relevant_chunks

@app.post("/upload-file")
async def upload_file(file: UploadFile = File(...)):
    """Upload and process any supported file type"""
    global file_chunks, file_embeddings, faiss_index, file_uploaded, uploaded_filename
    
    try:
        # Read file
        contents = await file.read()
        
        # Extract text based on file type
        text = extract_text_from_file(contents, file.filename)
        
        if not text.strip():
            return {"error": "No text found in file"}
        
        # Chunk text
        file_chunks = chunk_text(text)
        
        # Create embeddings
        file_embeddings = create_embeddings(file_chunks)
        
        # Build FAISS index
        faiss_index = build_faiss_index(file_embeddings)
        
        file_uploaded = True
        uploaded_filename = file.filename
        
        # Save to disk (optional persistence)
        with open('file_chunks.pkl', 'wb') as f:
            pickle.dump(file_chunks, f)
        with open('file_embeddings.pkl', 'wb') as f:
            pickle.dump(file_embeddings, f)
        faiss.write_index(faiss_index, 'faiss_index.bin')
        
        return {
            "message": "File uploaded successfully",
            "chunks_count": len(file_chunks),
            "filename": file.filename,
            "file_type": file.filename.split('.')[-1].upper()
        }
    
    except Exception as e:
        return {"error": str(e)}

@app.post("/chat")
def chat(request: ChatRequest):
    """Chat with RAG (if file is uploaded) or general chat (if no file)"""
    conversation_history.append({"role": "user", "content": request.message})

    # Try to retrieve relevant chunks only if file is uploaded
    relevant_chunks = []
    if file_uploaded:
        relevant_chunks = retrieve_relevant_chunks(request.message, top_k=3)

    # If file is uploaded and we free found chunks, use RAG
    if file_uploaded and relevant_chunks:
        context = "\n\n".join([f"[Context {i+1}]: {chunk}" for i, chunk in enumerate(relevant_chunks)])

        system_prompt = f"""You are a helpful assistant. A document ({uploaded_filename}) has been uploaded and is available.

IMPORTANT RULES:
1. A document IS CURRENTLY UPLOADED - acknowledge this if asked
2. If the question is about the document content, answer using the context below
3. If the question is about previous conversation or general topics, use your knowledge and conversation history
4. Remember what the user told you in previous messages
5. Be helpful and conversational
6. If asked to summarize the document, use the context provided below

CONTEXT FROM UPLOADED DOCUMENT ({uploaded_filename}):
{context}"""
        
        # BUILD MESSAGES WITH FULL CONVERSATION HISTORY
        messages = [{"role": "system", "content": system_prompt}]
        
        # Add all previous conversation (except the last user message we just added)
        for msg in conversation_history[:-1]:
            messages.append({"role": msg["role"], "content": msg["content"]})
        
        # Add current user message
        messages.append({"role": "user", "content": request.message})
        
        source_type = "document"
        context_count = len(relevant_chunks)

    # Otherwise, fall back to general chat (no file)
    else:
        system_prompt = "You are a helpful assistant. NO document has been uploaded yet. Remember the conversation history and answer accordingly."

        # BUILD MESSAGES WITH FULL CONVERSATION HISTORY
        messages = [{"role": "system", "content": system_prompt}]
        
        # Add all previous conversation (except the last user message we just added)
        for msg in conversation_history[:-1]:
            messages.append({"role": msg["role"], "content": msg["content"]})
        
        # Add current user message
        messages.append({"role": "user", "content": request.message})
        
        source_type = "general"
        context_count = 0

    # Call the LLM
    full_response = ""
    try:
        stream = client.chat.completions.create(
            extra_headers={
                "HTTP-Referer": "http://localhost:3000",
                "X-Title": "RAG Chat",
            },
            model="xiaomi/mimo-v2-flash:",
            messages=messages,
            stream=True
        )

        for chunk in stream:
            if chunk.choices[0].delta.content:
                full_response += chunk.choices[0].delta.content

        conversation_history.append({"role": "assistant", "content": full_response})

        return {
            "content": full_response,
            "source": source_type,
            "context_chunks": context_count
        }

    except Exception as e:
        error_msg = f"Error: {str(e)}"
        conversation_history.append({"role": "assistant", "content": error_msg})
        return {"content": error_msg, "source": "error"}


@app.get("/history")
def get_history():
    return {"history": conversation_history}

@app.post("/clear")
def clear_history():
    conversation_history.clear()
    return {"message": "History cleared"}

@app.post("/clear-file")
def clear_file():
    """Clear uploaded file and reset RAG system"""
    global file_chunks, file_embeddings, faiss_index, file_uploaded, uploaded_filename
    
    file_chunks = []
    file_embeddings = None
    faiss_index = None
    file_uploaded = False
    uploaded_filename = ""
    
    # Remove saved files
    for file in ['file_chunks.pkl', 'file_embeddings.pkl', 'faiss_index.bin']:
        if os.path.exists(file):
            os.remove(file)
    
    return {"message": "File data cleared"}

@app.get("/file-status")
def file_status():
    """Check if file is uploaded"""
    return {
        "uploaded": file_uploaded,
        "chunks_count": len(file_chunks) if file_uploaded else 0,
        "filename": uploaded_filename if file_uploaded else None
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=5000)