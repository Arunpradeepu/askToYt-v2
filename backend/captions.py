from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import re
import logging
import requests
import json

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class URLRequest(BaseModel):
    url: str

def extract_video_id(url: str):
    patterns = [
        r'(?:youtube\.com\/watch\?v=)([^&\n?#]+)',
        r'(?:youtu\.be\/)([^&\n?#]+)',
        r'(?:youtube\.com\/embed\/)([^&\n?#]+)',
        r'^([a-zA-Z0-9_-]{11})$'
    ]
    
    for pattern in patterns:
        match = re.search(pattern, url)
        if match:
            video_id = match.group(1)
            logger.info(f"Extracted video ID: {video_id}")
            return video_id
    return None

def get_captions_from_youtube(video_id: str):
    """Extract captions by scraping YouTube page"""
    try:
        watch_url = f"https://www.youtube.com/watch?v={video_id}"
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        }
        
        session = requests.Session()
        response = session.get(watch_url, headers=headers, timeout=15)
        
        if response.status_code != 200:
            logger.error(f"Failed to fetch page: {response.status_code}")
            return None
        
        html = response.text
        
        # Find caption tracks in the page
        if '"captionTracks"' in html:
            start = html.find('"captionTracks"')
            if start != -1:
                bracket_start = html.find('[', start)
                if bracket_start != -1:
                    bracket_count = 0
                    end = bracket_start
                    for i in range(bracket_start, min(bracket_start + 10000, len(html))):
                        if html[i] == '[':
                            bracket_count += 1
                        elif html[i] == ']':
                            bracket_count -= 1
                            if bracket_count == 0:
                                end = i + 1
                                break
                    
                    caption_json = html[bracket_start:end]
                    caption_tracks = json.loads(caption_json)
                    
                    # Get English caption track
                    for track in caption_tracks:
                        if 'baseUrl' in track:
                            caption_url = track['baseUrl']
                            logger.info(f"Fetching captions from: {caption_url[:100]}...")
                            
                            # Fetch captions with proper headers
                            caption_headers = {
                                'User-Agent': headers['User-Agent'],
                                'Accept': '*/*',
                                'Accept-Language': 'en-US,en;q=0.9',
                                'Referer': watch_url
                            }
                            
                            caption_response = session.get(caption_url, headers=caption_headers, timeout=15)
                            
                            if caption_response.status_code == 200 and caption_response.text:
                                logger.info(f"Caption response length: {len(caption_response.text)}")
                                
                                # Parse XML
                                from xml.etree import ElementTree as ET
                                try:
                                    root = ET.fromstring(caption_response.text)
                                    captions = []
                                    
                                    for text_elem in root.findall('.//text'):
                                        if text_elem.text:
                                            text = text_elem.text
                                            # Decode HTML entities
                                            text = text.replace('&amp;', '&')
                                            text = text.replace('&#39;', "'")
                                            text = text.replace('&quot;', '"')
                                            text = text.replace('\n', ' ')
                                            captions.append(text.strip())
                                    
                                    if captions:
                                        result = '\n\n'.join(captions)
                                        logger.info(f"Extracted {len(captions)} caption segments")
                                        return result
                                except ET.ParseError as e:
                                    logger.error(f"XML parse error: {e}")
                            else:
                                logger.error(f"Caption request failed: {caption_response.status_code}")
        
        logger.error("No caption tracks found in page")
        return None
        
    except Exception as e:
        logger.error(f"Error getting captions: {str(e)}", exc_info=True)
        return None

@app.post("/get-captions")
async def get_captions(request: URLRequest):
    try:
        logger.info(f"Received URL: {request.url}")
        
        video_id = extract_video_id(request.url)
        if not video_id:
            raise HTTPException(status_code=400, detail="Invalid YouTube URL")
        
        captions = get_captions_from_youtube(video_id)
        
        if not captions:
            raise HTTPException(
                status_code=400, 
                detail="Could not retrieve captions. The video may not have captions, or they may be disabled."
            )
        
        return {
            "captions": captions,
            "video_id": video_id
        }
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Server error: {str(e)}")

@app.get("/")
async def root():
    return {"message": "YouTube Caption API is running", "status": "ok"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, log_level="info")