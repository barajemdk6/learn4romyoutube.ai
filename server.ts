import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import YouTubeTranscriptApi from 'youtube-transcript-api-node';

async function startServer() {
  const app = express();
  const PORT = 3000;
  const ytApi = new YouTubeTranscriptApi();

  app.use(express.json());

  // API Route: Fetch Transcript
  app.post("/api/transcript", async (req, res) => {
    const { videoUrl } = req.body;
    if (!videoUrl) {
      return res.status(400).json({ error: "Video URL is required" });
    }

    try {
      const videoId = extractVideoId(videoUrl);
      if (!videoId) {
        return res.status(400).json({ error: "Invalid YouTube URL" });
      }

      let snippets: any[] = [];
      let transcriptAvailable = false;

      try {
        const transcript = await ytApi.fetch(videoId);
        snippets = transcript.toRawData();
        transcriptAvailable = true;
      } catch (innerError: any) {
        console.log(`[INFO] Transcript unavailable for ${videoId} (YouTube rate limit/disabled). Falling back to AI Research mode. Error: ${innerError.message}`);
      }
      
      res.json({ 
        transcript: snippets,
        videoId: videoId,
        transcriptAvailable: transcriptAvailable,
        message: transcriptAvailable ? null : "YouTube is temporarily limiting transcript access for this video. Our AI can still research and summarize it for you using 'AI Research'."
      });
    } catch (error: any) {
      console.error("Server error:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  function extractVideoId(url: string) {
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
    const match = url.match(regExp);
    return (match && match[2].length === 11) ? match[2] : null;
  }

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
