import React, { useState, useEffect, useRef } from 'react';
import { MdContentCopy } from "react-icons/md";
import { FaRegThumbsDown, FaRegThumbsUp } from "react-icons/fa";
import { BiSolidUpArrowCircle } from "react-icons/bi";
import { AiOutlineFile } from "react-icons/ai";
import ReactMarkdown from "react-markdown";
import { FiPaperclip } from "react-icons/fi";
import './App.css';
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";


export default function ChatApp() {
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [fileUploaded, setFileUploaded] = useState(false);
  const [fileInfo, setFileInfo] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const API_URL = 'http://localhost:5000';

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    loadHistory();
    checkFileStatus();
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

  const checkFileStatus = async () => {
    try {
      const response = await fetch(`${API_URL}/file-status`);
      const data = await response.json();
      setFileUploaded(data.uploaded);
      if (data.uploaded) {
        setFileInfo({
          chunks_count: data.chunks_count,
          filename: data.filename
        });
      }
    } catch (error) {
      console.error('Error checking file status:', error);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const allowedExtensions = ['pdf', 'doc', 'docx', 'txt', 'csv', 'xlsx', 'xls', 'png', 'jpg', 'jpeg', 'bmp', 'tiff'];
    const fileExtension = file.name.split('.').pop().toLowerCase();

    if (!allowedExtensions.includes(fileExtension)) {
      alert('Unsupported file type! Supported: PDF, DOC, DOCX, TXT, CSV, XLSX, PNG, JPG, JPEG, BMP, TIFF');
      return;
    }

    setIsUploading(true);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch(`${API_URL}/upload-file`, {
        method: 'POST',
        body: formData
      });

      const data = await response.json();

      if (data.error) {
        alert(`Error: ${data.error}`);
      } else {
        setFileUploaded(true);
        setFileInfo({
          filename: data.filename,
          chunks_count: data.chunks_count,
          file_type: data.file_type
        });
        alert(`${data.file_type} file uploaded successfully! ${data.chunks_count} chunks created.`);
      }
    } catch (error) {
      console.error('Error uploading file:', error);
      alert('Failed to upload file');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const sendMessage = async () => {
    const message = inputMessage.trim();
    if (!message || isLoading) return;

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
        source: data.source,
        context_chunks: data.context_chunks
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

  const clearFile = async () => {
    if (!window.confirm('Remove uploaded file?')) return;

    try {
      await fetch(`${API_URL}/clear-file`, { method: 'POST' });
      setFileUploaded(false);
      setFileInfo(null);
    } catch (error) {
      console.error('Error clearing file:', error);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
  };

  return (
    <div className="app-container">
      {/* Top Header */}
      <div className="top-header">
        <div className="header-logo">
          <AiOutlineFile size={24} color="gray" />
          <span className="app-title">RagGPT</span>
        </div>
      </div>

      {/* Chat Messages */}
      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="welcome-message">
            <h3>{fileUploaded ? 'File Loaded - Ready to Chat!' : 'Welcome to RAG Chat'}</h3>
            <p>
              {fileUploaded
                ? 'Ask questions about your uploaded document, or chat about anything else!'
                : 'Start chatting or upload a file (PDF, DOC, TXT, CSV, XLSX, Images) to ask questions about it.'}
            </p>
          </div>
        )}

        {messages.map((msg, index) => (
          <div key={index} className="message-container">
            <div className="message-wrapper">
              <div className={`msg ${msg.role}`}>
                <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ inline, className, children, ...props }) {
  const match = /language-(\w+)/.exec(className || "");

  return !inline ? (
    <SyntaxHighlighter
      style={oneDark}
      language={match ? match[1] : "text"}
      PreTag="div"
      customStyle={{
        background: "#0b1e3d",
        borderRadius: "8px",
        padding: "14px",
        fontSize: "14px",
        fontFamily: "JetBrains Mono, Fira Code, Consolas, monospace",
        margin: "0",
      }}
      codeTagProps={{
        style: {
          fontFamily: "JetBrains Mono, Fira Code, Consolas, monospace",
          fontSize: "14px",
        }
      }}
      {...props}
    >
      {String(children).replace(/\n$/, "")}
    </SyntaxHighlighter>
  ) : (
    <code className="inline-code" {...props}>
      {children}
    </code>
  );
},
        }}
      >
        {msg.content}
      </ReactMarkdown>
              </div>
            </div>

            {msg.role === 'assistant' && (
              <div className="action-icons">
                {msg.source === 'document' && (
                  <span className="source-label">From Document ({msg.context_chunks} sources)</span>
                )}
                <MdContentCopy 
                  size={18} 
                  onClick={() => copyToClipboard(msg.content)} 
                  className="icon-hover"
                />
                <FaRegThumbsUp className="icon-hover" />
                <FaRegThumbsDown className="icon-hover" />
              </div>
            )}
          </div>
        ))}

        {isLoading && <div className="loading-text">Thinking...</div>}
        <div ref={messagesEndRef} />
      </div>

      {/* File Info Above Input - Fixed Position */}
      {fileUploaded && (
        <div className="file-info-container">
          <div className="file-info-box">
            <AiOutlineFile size={20} color="green" />
            <span className="file-info-text">
              {fileInfo?.filename} ({fileInfo?.chunks_count} chunks)
            </span>
            <button onClick={clearFile} className="file-remove-btn">
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Input Box - Fixed Position */}
      <div className="input-container">
        <div className="input-box">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.txt,.csv,.xlsx,.xls,.png,.jpg,.jpeg,.bmp,.tiff"
            onChange={handleFileUpload}
            style={{ display: 'none' }}
          />
          
          <div
            onClick={() => !isUploading && fileInputRef.current?.click()}
            className={`paperclip-btn ${isUploading ? 'disabled' : ''}`}
          >
            <FiPaperclip color="white" size={20} />
          </div>

          <input
            type="text"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder={fileUploaded ? "Ask about the document or anything..." : "Ask me anything..."}
            disabled={isLoading}
            className="text-input"
          />
          
          <button
            onClick={sendMessage}
            disabled={isLoading || !inputMessage.trim()}
            className="send-btn"
          >
            <BiSolidUpArrowCircle color={inputMessage.trim() ? 'black' : 'gray'} />
          </button>
        </div>
      </div>
    </div>
  );
}