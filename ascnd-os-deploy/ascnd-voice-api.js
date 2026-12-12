"use strict";
module.exports = function installVoice(app) {
  let last = 0;
  app.post("/api/voice/session", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!req.authUser) return res.status(401).json({error:"Sign in first."});
    const key = process.env.ELEVENLABS_API_KEY?.trim(), agent = process.env.ELEVENLABS_AGENT_ID?.trim(), branch = process.env.ELEVENLABS_BRANCH_ID?.trim();
    if (!key || !agent) return res.status(503).json({error:"Configure ElevenLabs credentials on the server."});
    if (Date.now()-last < 3000) return res.status(429).json({error:"Wait a few seconds before reconnecting."});
    last=Date.now();
    try {
      const query = new URLSearchParams({agent_id:agent});
      if(branch) query.set("branch_id",branch);
      const r=await fetch("https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?"+query.toString(), {
        headers:{"xi-api-key":key}, signal:AbortSignal.timeout(15000)
      });
      if(!r.ok) {
        // Never surface raw upstream messages, API key, agent ID or signed URLs.
        let code = "";
        try { const body = await r.json(); code = String(body?.detail?.status || body?.detail?.code || "").toLowerCase(); } catch {}
        const messages = {
          quota_exceeded:"ElevenLabs credits or API-key quota exhausted. Check your usage and key credit limit.",
          insufficient_credits:"ElevenLabs credits exhausted. Check your subscription usage.",
          invalid_api_key:"ElevenLabs rejected the API key. Verify the key saved in Render.",
          missing_permissions:"ElevenLabs API key lacks the required Agents permission. Check the key's permissions.",
          insufficient_permissions:"ElevenLabs API key lacks the required Agents permission. Check the key's permissions.",
          agent_not_found:"ElevenLabs could not find James. Verify the agent ID and the key's workspace.",
          branch_not_found:"ElevenLabs could not find the configured agent branch. Verify the saved branch ID.",
          agent_not_available:"James is unavailable in ElevenLabs. Check the agent's status and access settings.",
          rate_limit_exceeded:"ElevenLabs is rate limiting the connection. Wait a moment and retry."
        };
        const fallback = {401:"ElevenLabs rejected authentication. Verify the Render API key, key permissions and workspace.",403:"ElevenLabs denied access. Check the API key permissions, restrictions and agent access.",404:"ElevenLabs could not find the agent. Check the saved agent ID and workspace.",429:"ElevenLabs rate or usage limit reached. Check credits, limits and retry shortly."};
        const safe = Object.hasOwn(messages,code) ? messages[code] : fallback[r.status] || "ElevenLabs could not create a voice session. Check your agent and provider status.";
        return res.status(502).json({error:safe+" (ElevenLabs HTTP "+r.status+")"});
      }
      const data=await r.json();
      if(typeof data.signed_url !== "string" || !data.signed_url.startsWith("wss://")) throw Error("Invalid signed URL");
      res.json({signedUrl:data.signed_url});
    } catch {res.status(502).json({error:"Unable to reach ElevenLabs."});}
  });
};
