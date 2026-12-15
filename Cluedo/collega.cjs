"use strict";
const {createHash} = require("node:crypto");

// Mount before express.json(), outside the site's public files.
module.exports = function collegaCluedo(app, richiediAuth, cookieParser, sonoBloccatiTraLoro, registraLogChat) {
  const sessions = new Map();
  const parseCookies = cookieParser();
  let server;

  function serve(req,res,identity,next) {
    server ||= import("./network/run.mjs");
    server.then(({cluedoHandler}) => cluedoHandler(req,res,identity)).catch(next);
  }

  app.use("/Cluedo", parseCookies, (req,res,next) => {
    res.setHeader("Cache-Control","private, no-store");
    const cookie = req.cookies?.token;
    const page = req.method==="GET" && ["/","/index.html"].includes(req.path) && req.accepts("html");
    const login = () => {
      if(!page)return res.status(401).json({error:"Accedi a Giochi Società per giocare a Cluedo."});
      const to=new URL("https://api.giochisocieta.com/Cluedo/");
      if(typeof req.query.invito==="string" && /^[A-Z0-9]{24}$/i.test(req.query.invito))to.searchParams.set("invito",req.query.invito);
      return res.redirect("/login.html?redirect="+encodeURIComponent(to.href));
    };
    if (typeof cookie !== "string" || !cookie) return login();
    // The host prefers Authorization over its cookie. Never let a header override the cookie.
    delete req.headers.authorization;
    const digest = createHash("sha256").update(cookie).digest("hex");
    const cached = sessions.get(digest);
    if (cached && cached.until > Date.now()) return serve(req,res,cached.identity,next);
    sessions.delete(digest);

    // Only the site's auth middleware can populate the cache. Limit repeated Firebase
    // lookups during polling without extending a signed session beyond its expiry.
    // Only the HTML page should return to sign-in when a cookie has expired.
    const authResponse = page ? {
      clearCookie: (...args) => res.clearCookie(...args),
      status: status => status===401 ? {json:login} : res.status(status)
    } : res;
    Promise.resolve(richiediAuth(req,authResponse,error => {
      if (error) return next(error);
      const {uid,nickname,exp} = req.utente ?? {};
      if (typeof uid !== "string" || !uid.trim() || typeof nickname !== "string" || !nickname.trim()) return login();
      const identity = {uid,nickname,sonoBloccatiTraLoro,registraLogChat};
      const now = Date.now();
      const until = Math.min(now + 30000, exp == null ? Infinity : Number(exp)*1000);
      if (!(until > now)) return login();
      if (sessions.size >= 4096) {
        for (const [key,value] of sessions) if (value.until <= now) sessions.delete(key);
        if (sessions.size >= 4096) sessions.delete(sessions.keys().next().value);
      }
      sessions.set(digest,{identity,until});
      serve(req,res,identity,next);
    })).catch(next);
  });
};
