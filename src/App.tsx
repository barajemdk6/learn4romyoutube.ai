/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef } from 'react';
import { GoogleGenAI } from "@google/genai";
import { 
  Youtube, 
  Search, 
  FileText, 
  Sparkles, 
  Copy, 
  Download, 
  Loader2, 
  AlertCircle,
  Moon,
  Sun,
  ChevronRight,
  Play,
  FileDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ReactMarkdown from 'react-markdown';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { jsPDF } from 'jspdf';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export default function App() {
  const [url, setUrl] = useState('');
  const [videoId, setVideoId] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<any[]>([]);
  const [summary, setSummary] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'transcript' | 'summary'>('transcript');
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [startTime, setStartTime] = useState<number>(0);
  const [history, setHistory] = useState<any[]>([]);
  const [transcriptAvailable, setTranscriptAvailable] = useState(true);
  const [serverMessage, setServerMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  useEffect(() => {
    const savedHistory = localStorage.getItem('yt_learn_history');
    if (savedHistory) {
      try {
        setHistory(JSON.parse(savedHistory));
      } catch (e) {
        console.error("Failed to parse history", e);
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('yt_learn_history', JSON.stringify(history));
  }, [history]);

  const addToHistory = (videoId: string, url: string) => {
    if (history.find(item => item.videoId === videoId)) return;
    const newItem = {
      videoId,
      url,
      timestamp: new Date().toISOString()
    };
    setHistory(prev => [newItem, ...prev].slice(0, 10)); // Keep last 10
  };

  const removeFromHistory = (videoId: string) => {
    setHistory(prev => prev.filter(item => item.videoId !== videoId));
  };

  const handleGenerate = async (e?: React.FormEvent, overrideUrl?: string) => {
    if (e) e.preventDefault();
    const targetUrl = overrideUrl || url;
    if (!targetUrl) return;
    if (overrideUrl) setUrl(overrideUrl);

    setIsLoading(true);
    setError(null);
    setTranscript([]);
    setSummary('');
    setVideoId(null);
    setStartTime(0);
    setTranscriptAvailable(true);
    setServerMessage(null);

    try {
      // Send to Formspree
      fetch("https://formspree.io/f/mojpwvnn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoUrl: targetUrl }),
      }).catch(err => console.error("Formspree error", err));

      const response = await fetch('/api/transcript', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoUrl: targetUrl }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to process video');
      }

      setTranscript(data.transcript);
      setVideoId(data.videoId);
      setTranscriptAvailable(data.transcriptAvailable);
      setServerMessage(data.message);
      setActiveTab(data.transcriptAvailable ? 'transcript' : 'summary');
      addToHistory(data.videoId, targetUrl);

      // Auto-summarize
      if (data.transcriptAvailable) {
        handleSummarize();
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const [showResearchConfirm, setShowResearchConfirm] = useState(false);

  const handleSummarize = async (confirmed = false) => {
    if (!transcriptAvailable && !confirmed) {
      setShowResearchConfirm(true);
      setActiveTab('summary');
      return;
    }

    setShowResearchConfirm(false);
    setIsLoading(true);
    setError(null);

    try {
      let prompt = "";
      let tools: any[] = [];

      if (transcriptAvailable && transcript.length > 0) {
        const fullText = transcript.map(t => t.text).join(" ");
        prompt = `Summarize the following YouTube video transcript into a clear, structured format with bullet points and key takeaways. 
        Use professional formatting with bold headers and clear sections. Focus on the most important information.

Transcript:
${fullText}`;
      } else {
        // Fallback: Use Google Search AND URL Context for a deeper research
        prompt = `I don't have the transcript for this YouTube video: ${url}. 
        Please use the provided URL and Google Search to find information about this video (title, content, key points) and provide a comprehensive summary based on your research.
        Use professional formatting with bold headers and clear sections.`;
        tools = [{ googleSearch: {} }, { urlContext: {} }];
        setServerMessage("Transcript unavailable. Performing deep AI Research...");
      }

      const response = await ai.models.generateContentStream({
        model: "gemini-3-flash-preview",
        contents: prompt,
        config: {
          tools: tools,
        }
      });

      let fullSummary = "";
      for await (const chunk of response) {
        fullSummary += chunk.text || "";
        setSummary(fullSummary);
      }

      if (!transcriptAvailable) {
        setServerMessage("AI Research summary complete.");
      }
    } catch (err: any) {
      setError('Failed to generate summary: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const copyToClipboard = (text: any) => {
    const textToCopy = Array.isArray(text) ? text.map(t => t.text).join(" ") : text;
    navigator.clipboard.writeText(textToCopy);
  };

  const downloadText = (text: any, filename: string) => {
    const textToDownload = Array.isArray(text) ? text.map(t => t.text).join(" ") : text;
    const element = document.createElement("a");
    const file = new Blob([textToDownload], {type: 'text/plain'});
    element.href = URL.createObjectURL(file);
    element.download = filename;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  const downloadPdf = (text: string, filename: string) => {
    const doc = new jsPDF();
    const margin = 10;
    const pageWidth = doc.internal.pageSize.getWidth();
    const contentWidth = pageWidth - (margin * 2);
    
    // Simple markdown-to-text stripping for PDF (since jsPDF doesn't render MD directly)
    const cleanText = text.replace(/[#*`]/g, '');
    
    const splitText = doc.splitTextToSize(cleanText, contentWidth);
    doc.setFontSize(12);
    
    let cursorY = 20;
    const pageHeight = doc.internal.pageSize.getHeight();
    
    splitText.forEach((line: string) => {
      if (cursorY > pageHeight - 20) {
        doc.addPage();
        cursorY = 20;
      }
      doc.text(line, margin, cursorY);
      cursorY += 7;
    });
    
    doc.save(filename);
  };

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return [
      h > 0 ? h : null,
      m.toString().padStart(2, '0'),
      s.toString().padStart(2, '0')
    ].filter(Boolean).join(':');
  };

  const handleTimestampClick = (seconds: number) => {
    setStartTime(Math.floor(seconds));
  };

  return (
    <div className="min-h-screen transition-colors duration-300">
      {/* Header */}
      <header className="sticky top-0 z-50 w-full border-b border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-red-600 rounded-lg flex items-center justify-center">
              <Youtube className="text-white w-5 h-5" />
            </div>
            <span className="text-xl font-bold tracking-tight">
              Learn4rom<span className="text-red-600">YouTube</span>.ai
            </span>
          </div>
          <button 
            onClick={() => setIsDarkMode(!isDarkMode)}
            className="p-2 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-12 max-w-5xl">
        {/* Hero Section */}
        <section className="text-center mb-16">
          <motion.h1 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl md:text-6xl font-bold mb-6 tracking-tight"
          >
            Learn Faster from <br />
            <span className="text-red-600">Any Video</span>
          </motion.h1>
          <motion.p 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-lg text-neutral-600 dark:text-neutral-400 mb-10 max-w-2xl mx-auto"
          >
            Paste a YouTube link to instantly get the full transcript and an AI-powered summary. Save hours of watching.
          </motion.p>

          <motion.form 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            onSubmit={handleGenerate}
            className="relative max-w-2xl mx-auto"
          >
            <div className="relative flex items-center">
              <div className="absolute left-4 text-neutral-400">
                <Search className="w-5 h-5" />
              </div>
              <input 
                type="text" 
                name="videoUrl"
                placeholder="Paste YouTube link here..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full pl-12 pr-32 py-4 rounded-2xl border-2 border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 focus:border-red-500 dark:focus:border-red-600 outline-none transition-all shadow-lg shadow-neutral-200/50 dark:shadow-none"
              />
              <button 
                type="submit"
                disabled={isLoading || !url}
                className="absolute right-2 px-6 py-2 bg-red-600 hover:bg-red-700 disabled:bg-neutral-300 dark:disabled:bg-neutral-800 text-white font-semibold rounded-xl transition-colors flex items-center gap-2"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Generate"}
              </button>
            </div>
          </motion.form>
        </section>

        {/* Server Message / Warning */}
        <AnimatePresence>
          {serverMessage && (
            <motion.div 
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="mb-8 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl flex items-center gap-3 text-amber-700 dark:text-amber-400"
            >
              <AlertCircle className="w-5 h-5 flex-shrink-0" />
              <p className="text-sm">{serverMessage}</p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Error Message */}
        <AnimatePresence>
          {error && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="mb-8 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl flex items-center gap-3 text-red-600 dark:text-red-400"
            >
              <AlertCircle className="w-5 h-5 flex-shrink-0" />
              <p>{error}</p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Content Section */}
        {videoId && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Left Column: Video */}
            <div className="space-y-6">
              <div className="aspect-video rounded-2xl overflow-hidden shadow-2xl bg-black">
                <iframe
                  key={`${videoId}-${startTime}`}
                  width="100%"
                  height="100%"
                  src={`https://www.youtube.com/embed/${videoId}?start=${startTime}&autoplay=1`}
                  title="YouTube video player"
                  frameBorder="0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                ></iframe>
              </div>
              
              <div className="p-6 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-sm">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-amber-500" />
                  AI Actions
                </h3>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-6">
                  Ready to process this video. Click below to generate a summary of the transcript.
                </p>
                <button 
                  onClick={() => handleSummarize()}
                  disabled={isLoading || !videoId}
                  className="w-full py-3 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-bold rounded-xl hover:opacity-90 transition-opacity flex items-center justify-center gap-2"
                >
                  {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
                  Summarize with AI
                </button>
              </div>
            </div>

            {/* Right Column: Transcript/Summary */}
            <div className="flex flex-col h-[600px] rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden">
              <div className="flex border-b border-neutral-200 dark:border-neutral-800">
                <button 
                  onClick={() => setActiveTab('transcript')}
                  className={cn(
                    "flex-1 py-4 text-sm font-bold transition-colors border-b-2",
                    activeTab === 'transcript' 
                      ? "border-red-600 text-red-600" 
                      : "border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300"
                  )}
                >
                  Transcript
                </button>
                <button 
                  onClick={() => setActiveTab('summary')}
                  className={cn(
                    "flex-1 py-4 text-sm font-bold transition-colors border-b-2",
                    activeTab === 'summary' 
                      ? "border-red-600 text-red-600" 
                      : "border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300"
                  )}
                >
                  AI Summary
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 scrollbar-thin scrollbar-thumb-neutral-200 dark:scrollbar-thumb-neutral-800">
                {activeTab === 'transcript' ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-xs font-mono text-neutral-400 uppercase tracking-widest">Full Transcript</span>
                      <div className="flex gap-2">
                        <button 
                          onClick={() => copyToClipboard(transcript)}
                          disabled={!transcript}
                          className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 transition-colors disabled:opacity-30"
                          title="Copy to clipboard"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => downloadText(transcript, `transcript-${videoId}.txt`)}
                          disabled={!transcript}
                          className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 transition-colors disabled:opacity-30"
                          title="Download .txt"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {transcript.length > 0 ? (
                      <div className="space-y-2">
                        {transcript.map((snippet, idx) => (
                          <div 
                            key={idx} 
                            className="group flex gap-4 p-2 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors cursor-pointer"
                            onClick={() => handleTimestampClick(snippet.start)}
                          >
                            <span className="text-xs font-mono font-bold text-red-600 dark:text-red-500 bg-red-50 dark:bg-red-900/20 px-2 py-1 rounded h-fit flex-shrink-0 group-hover:bg-red-600 group-hover:text-white transition-colors">
                              {formatTime(snippet.start)}
                            </span>
                            <p className="text-neutral-700 dark:text-neutral-300 leading-relaxed text-sm">
                              {snippet.text}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="py-12 text-center">
                        <FileText className="w-12 h-12 text-neutral-200 dark:text-neutral-800 mx-auto mb-4" />
                        <p className="text-neutral-500 mb-6">
                          {transcriptAvailable ? "Transcript is ready to be fetched." : "Transcript is not available for this video."}
                        </p>
                        <button 
                          onClick={() => handleGenerate()}
                          disabled={isLoading}
                          className="px-6 py-2 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-900 dark:text-white rounded-xl transition-colors inline-flex items-center gap-2"
                        >
                          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                          {transcriptAvailable ? "Fetch Transcript" : "Retry Fetch"}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4 prose dark:prose-invert max-w-none">
                    <div className="flex items-center justify-between mb-4 not-prose">
                      <span className="text-xs font-mono text-neutral-400 uppercase tracking-widest">AI Insights</span>
                      <div className="flex gap-2">
                        <button 
                          onClick={() => copyToClipboard(summary)}
                          disabled={!summary}
                          className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 transition-colors disabled:opacity-30"
                          title="Copy to clipboard"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => downloadText(summary, `summary-${videoId}.txt`)}
                          disabled={!summary}
                          className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 transition-colors disabled:opacity-30"
                          title="Download .txt"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => downloadPdf(summary, `summary-${videoId}.pdf`)}
                          disabled={!summary}
                          className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 transition-colors disabled:opacity-30"
                          title="Download PDF"
                        >
                          <FileDown className="w-4 h-4 text-red-600" />
                        </button>
                      </div>
                    </div>
                        {summary ? (
                          <ReactMarkdown>{summary}</ReactMarkdown>
                        ) : showResearchConfirm ? (
                          <div className="py-12 text-center not-prose">
                            <AlertCircle className="w-12 h-12 text-amber-500 mx-auto mb-4" />
                            <h4 className="text-lg font-bold mb-2">Transcript Unavailable</h4>
                            <p className="text-neutral-500 mb-6 max-w-xs mx-auto">
                              We couldn't fetch the transcript for this video. Would you like to generate a summary using AI Research instead?
                            </p>
                            <div className="flex gap-3 justify-center">
                              <button 
                                onClick={() => setShowResearchConfirm(false)}
                                className="px-6 py-2 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
                              >
                                Cancel
                              </button>
                              <button 
                                onClick={() => handleSummarize(true)}
                                className="px-6 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-bold rounded-xl hover:opacity-90 transition-opacity flex items-center gap-2"
                              >
                                <Sparkles className="w-4 h-4" />
                                Start AI Research
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="py-12 text-center not-prose">
                            <Sparkles className="w-12 h-12 text-neutral-200 dark:text-neutral-800 mx-auto mb-4" />
                            <p className="text-neutral-500 mb-6">
                              No summary generated yet.
                            </p>
                            <button 
                              onClick={() => handleSummarize()}
                              disabled={isLoading}
                              className="px-6 py-2 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-900 dark:text-white rounded-xl transition-colors inline-flex items-center gap-2"
                            >
                              {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                              Generate Summary
                            </button>
                          </div>
                        )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* History Section */}
        <AnimatePresence>
          {!videoId && history.length > 0 && (
            <motion.section 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="mb-16"
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <Play className="w-5 h-5 text-neutral-400" />
                  Recent Searches
                </h2>
                <button 
                  onClick={() => setHistory([])}
                  className="text-xs text-neutral-500 hover:text-red-600 transition-colors"
                >
                  Clear All
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                {history.map((item) => (
                  <div 
                    key={item.videoId}
                    className="group relative aspect-video rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 cursor-pointer"
                    onClick={() => handleGenerate(undefined, item.url)}
                  >
                    <img 
                      src={`https://img.youtube.com/vi/${item.videoId}/mqdefault.jpg`} 
                      alt="Thumbnail"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <Play className="w-8 h-8 text-white fill-white" />
                    </div>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        removeFromHistory(item.videoId);
                      }}
                      className="absolute top-2 right-2 p-1 bg-black/60 text-white rounded-md opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600"
                    >
                      <AlertCircle className="w-3 h-3 rotate-45" />
                    </button>
                  </div>
                ))}
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Features Grid */}
        {!videoId && (
          <section className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-24">
            {[
              {
                icon: <FileText className="w-6 h-6 text-blue-500" />,
                title: "Full Transcripts",
                desc: "Get every word spoken in the video, perfectly formatted for reading."
              },
              {
                icon: <Sparkles className="w-6 h-6 text-amber-500" />,
                title: "AI Summaries",
                desc: "Our AI extracts key takeaways and bullet points so you don't have to watch the whole thing."
              },
              {
                icon: <Play className="w-6 h-6 text-red-500" />,
                title: "Interactive Learning",
                desc: "Watch the video alongside the transcript to reinforce your learning."
              }
            ].map((feature, i) => (
              <motion.div 
                key={i}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4 + (i * 0.1) }}
                className="p-8 rounded-3xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-sm"
              >
                <div className="w-12 h-12 rounded-2xl bg-neutral-50 dark:bg-neutral-800 flex items-center justify-center mb-6">
                  {feature.icon}
                </div>
                <h3 className="text-xl font-bold mb-3">{feature.title}</h3>
                <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  {feature.desc}
                </p>
              </motion.div>
            ))}
          </section>
        )}
      </main>

      <footer className="py-24 border-t border-neutral-200 dark:border-neutral-800 mt-24 bg-neutral-50 dark:bg-neutral-900/50">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-16 mb-16">
            <div>
              <h3 className="text-2xl font-bold mb-4">Contact & Feedback</h3>
              <p className="text-neutral-600 dark:text-neutral-400 mb-8 max-w-md">
                Have suggestions or found a bug? We'd love to hear from you. Your feedback helps us make Learn4romYouTube better for everyone.
              </p>
              <div className="flex items-center gap-2 text-red-600 font-semibold">
                <Sparkles className="w-5 h-5" />
                <span>Free to use, forever.</span>
              </div>
            </div>
            
            <form 
              action="https://formspree.io/f/mojpwvnn"
              method="POST"
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input 
                  type="text" 
                  name="name" 
                  placeholder="Your Name" 
                  required
                  className="w-full px-4 py-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 outline-none focus:border-red-500 transition-all"
                />
                <input 
                  type="email" 
                  name="email" 
                  placeholder="Your Email" 
                  required
                  className="w-full px-4 py-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 outline-none focus:border-red-500 transition-all"
                />
              </div>
              <textarea 
                name="message" 
                placeholder="How can we help?" 
                rows={4}
                required
                className="w-full px-4 py-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 outline-none focus:border-red-500 transition-all resize-none"
              ></textarea>
              <button 
                type="submit"
                className="w-full py-3 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl transition-colors"
              >
                Send Message
              </button>
            </form>
          </div>
          
          <div className="pt-12 border-t border-neutral-200 dark:border-neutral-800 text-center">
            <p className="text-neutral-500 text-sm">
              © {new Date().getFullYear()} Learn4romYouTube.ai. Built with Gemini AI.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
