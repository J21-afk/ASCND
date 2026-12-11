"use strict";
module.exports = function installVoice(app) {
  let last = 0;
  app.post("/api/voice/session", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!req.authUser) return res.status(401).json({error:"Sign in first."});
    const key = process.env.ELEVENLABS_API_KEY, agent = process.env.ELEVENLABS_AGENT_ID;
    if (!key || !agent) return res.status(503).json({error:"Configure ElevenLabs credentials on the server."});
    if (Date.now()-last < 3000) return res.status(429).json({error:"Wait a few seconds before reconnecting."});
    last=Date.now();
    try {
      const r=await fetch("https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id="+encodeURIComponent(agent), {
        headers:{"xi-api-key":key}, signal:AbortSignal.timeout(15000)
      });
      if(!r.ok) return res.status(502).json({error:"ElevenLabs session unavailable. Check agent authentication, key and quota."});
      const data=await r.json();
      if(typeof data.signed_url !== "string" || !data.signed_url.startsWith("wss://")) throw Error("Invalid signed URL");
      res.json({signedUrl:data.signed_url});
    } catch {res.status(502).json({error:"Unable to reach ElevenLabs."});}
  });
};
