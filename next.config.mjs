// ffmpeg-static must stay outside the bundle, or its binary path points nowhere (build/stack.md, finding B).
export default {
  agentRules: false,
  devIndicators: false, // the stage is the whole window: nothing of the tooling's sits on it
  experimental: { agentUpgrade: false },
  serverExternalPackages: ["ffmpeg-static"],
  outputFileTracingIncludes: { "/api/note": ["./node_modules/ffmpeg-static/ffmpeg"] },
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "same-origin" },
    ] }];
  },
};
