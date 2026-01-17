import React, { useState, useEffect, useRef } from 'react';
import './App.css';
import { MdSend, MdContentCopy } from "react-icons/md";
import { FaRegThumbsDown, FaRegThumbsUp } from "react-icons/fa";
import { BiSolidUpArrowCircle } from "react-icons/bi";
import { AiOutlineFilePdf } from "react-icons/ai";
import ReactMarkdown from "react-markdown";

export default function ChatApp() {
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [pdfUploaded, setPdfUploaded] = useState(false);
  const [pdfInfo, setPdfInfo] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const API_URL = 'http://localhost:5000';

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    loadHistory();
    checkPdfStatus();
  }, []);

  const loadHistory = async () => {
    try {
      const response = await fetch(`${API_URL}/history`);
      const data = await response.json();
      setMessages(data.history);
    } catch (error) {
      console.error('Error loading history:', error);
    }
  };

  const checkPdfStatus = async () => {
    try {
      const response = await fetch(`${API_URL}/pdf-status`);
      const data = await response.json();
      setPdfUploaded(data.uploaded);
      if (data.uploaded) {
        setPdfInfo({ chunks_count: data.chunks_count });
      }
    } catch (error) {
      console.error('Error checking PDF status:', error);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.name.endsWith('.pdf')) {
      alert('Please upload a PDF file');
      return;
    }

    setIsUploading(true);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch(`${API_URL}/upload-pdf`, {
        method: 'POST',
        body: formData
      });

      const data = await response.json();

      if (data.error) {
        alert(`Error: ${data.error}`);
      } else {
        setPdfUploaded(true);
        setPdfInfo({
          filename: data.filename,
          chunks_count: data.chunks_count
        });
        setMessages([]);
        alert(`PDF uploaded successfully! ${data.chunks_count} chunks created.`);
      }
    } catch (error) {
      console.error('Error uploading PDF:', error);
      alert('Failed to upload PDF');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter') {
      sendMessage();
    }
  };

  const sendMessage = async () => {
    const message = inputMessage.trim();
    if (!message || isLoading) return;

    if (!pdfUploaded) {
      alert('Please upload a PDF document first!');
      return;
    }

    setInputMessage('');
    setIsLoading(true);

    setMessages(prev => [...prev, { role: 'user', content: message }]);

    try {
      const response = await fetch(`${API_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message })
      });

      const data = await response.json();
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        content: data.content,
        source: data.source 
      }]);

    } catch (error) {
      console.error('Error:', error);
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        content: 'Sorry, there was an error processing your message.' 
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const clearHistory = async () => {
    if (!window.confirm('Clear chat history?')) return;

    try {
      await fetch(`${API_URL}/clear`, { method: 'POST' });
      setMessages([]);
    } catch (error) {
      console.error('Error clearing history:', error);
    }
  };

  const clearPdf = async () => {
    if (!window.confirm('Remove uploaded PDF and clear all data?')) return;

    try {
      await fetch(`${API_URL}/clear-pdf`, { method: 'POST' });
      setPdfUploaded(false);
      setPdfInfo(null);
      setMessages([]);
    } catch (error) {
      console.error('Error clearing PDF:', error);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    alert('Copied to clipboard!');
  };

  return (
    <div>
      <h2 className='name'>RAG Edition</h2>
      
      {/* PDF Upload Section */}
      <div style={{ 
        padding: '10px 100px', 
        backgroundColor: '#f0f0f0', 
        marginBottom: '10px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center'
      }}>
        <div>
          {pdfUploaded ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <AiOutlineFilePdf size={24} color="green" />
              <span style={{ color: 'green' }}>
                PDF Loaded ({pdfInfo?.chunks_count} chunks)
              </span>
              <button 
                onClick={clearPdf}
                style={{ 
                  padding: '5px 10px', 
                  backgroundColor: '#ff4444', 
                  color: 'white', 
                  border: 'none', 
                  borderRadius: '4px',
                  cursor: 'pointer'
                }}
              >
                Remove PDF
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <AiOutlineFilePdf size={24} color="gray" />
              <span>No PDF uploaded</span>
            </div>
          )}
        </div>
        
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf"
            onChange={handleFileUpload}
            style={{ display: 'none' }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            style={{
              padding: '8px 16px',
              backgroundColor: '#4CAF50',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: isUploading ? 'not-allowed' : 'pointer',
              opacity: isUploading ? 0.6 : 1
            }}
          >
            {isUploading ? 'Uploading...' : 'Upload PDF'}
          </button>
        </div>
      </div>
      
      <div className='content' style={{ 
        height: 'calc(100vh - 250px)', 
        overflowY: 'auto', 
        padding: '10px 100px 100px 100px', 
        marginBottom: '10px' 
      }}>
        {!pdfUploaded && messages.length === 0 && (
          <div style={{ textAlign: 'center', padding: '50px', color: '#666' }}>
            <AiOutlineFilePdf size={64} color="#ccc" />
            <h3>Upload a PDF to get started</h3>
            <p>Once uploaded, you can ask questions about the document content</p>
          </div>
        )}
        
        {messages.map((msg, index) => (
          <div key={index} style={{ textAlign: msg.role === 'user' ? 'right' : 'left' }}>
            <div className={`msg-wrap ${msg.role}`}>
              <div className='msg'>
                <ReactMarkdown>{msg.content}</ReactMarkdown>
              </div>
            </div>
            <div className='copy' style={{display: msg.role === 'user' ? 'none' : 'flex'}}>
              <MdContentCopy 
                size={18} 
                onClick={() => copyToClipboard(msg.content)}
                style={{ cursor: 'pointer' }}
              />
              <MdSend size={18} />
              <FaRegThumbsUp style={{ cursor: 'pointer' }} />
              <FaRegThumbsDown style={{ cursor: 'pointer' }} />
            </div>
          </div>
        ))}
        {isLoading && <div style={{ textAlign: 'center', color: '#666' }}>Loading...</div>}
        <div ref={messagesEndRef} />
      </div>

      <div className='inputBox'>
        <input
          type="text"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          onKeyPress={handleKeyPress}
          placeholder={pdfUploaded ? "Ask about the document..." : "Upload a PDF first..."}
          disabled={isLoading || !pdfUploaded}
        />
        <button 
          onClick={sendMessage} 
          disabled={isLoading || !inputMessage.trim() || !pdfUploaded}
        >
          <BiSolidUpArrowCircle color={pdfUploaded && inputMessage.trim() ? 'black' : 'gray'}/>
        </button>
      </div>
    </div>
  );
}