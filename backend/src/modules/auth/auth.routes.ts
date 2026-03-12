import { Router } from "express";
import { createRateLimit } from "./auth.rate-limit";
import {
  authErrorHandler,
  csrfToken,
  completeProfile,
  adminLogin,
  exchangeOAuthCode,
  facebookOAuthCallback,
  googleOAuthCallback,
  linkAuthProvider,
  listAuthProviders,
  login,
  logout,
  me,
  refresh,
  register,
  startFacebookSignIn,
  startGoogleSignIn,
  unlinkAuthProvider,
} from "./auth.controller";
import { requireAuth } from "./auth.middleware";

export const authRouter = Router();

const loginRateLimit = createRateLimit({
  keyPrefix: "auth:login",
  limit: 5,
  windowSeconds: 15 * 60,
  message: "Too many login attempts. Please try again later.",
  keyParts: (req) => [typeof req.body?.email === "string" ? req.body.email.toLowerCase() : null],
});

const adminLoginRateLimit = createRateLimit({
  keyPrefix: "auth:admin:login",
  limit: 5,
  windowSeconds: 15 * 60,
  message: "Too many admin login attempts. Please try again later.",
  keyParts: (req) => [typeof req.body?.email === "string" ? req.body.email.toLowerCase() : null],
});

const registerRateLimit = createRateLimit({
  keyPrefix: "auth:register",
  limit: 5,
  windowSeconds: 60 * 60,
  message: "Too many registration attempts. Please try again later.",
  keyParts: (req) => [typeof req.body?.email === "string" ? req.body.email.toLowerCase() : null],
});

const refreshRateLimit = createRateLimit({
  keyPrefix: "auth:refresh",
  limit: 20,
  windowSeconds: 15 * 60,
  message: "Too many refresh attempts. Please sign in again shortly.",
});

const oauthStartRateLimit = createRateLimit({
  keyPrefix: "auth:oauth:start",
  limit: 10,
  windowSeconds: 15 * 60,
  message: "Too many OAuth attempts. Please try again later.",
});

authRouter.post("/register", registerRateLimit, (req, res) => {
  register(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/register", res));
});

authRouter.post("/login", loginRateLimit, (req, res) => {
  login(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/login", res));
});

authRouter.post("/admin/login", adminLoginRateLimit, (req, res) => {
  adminLogin(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/admin/login", res));
});

authRouter.post("/refresh", refreshRateLimit, (req, res) => {
  refresh(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/refresh", res));
});

authRouter.post("/logout", (req, res) => {
  logout(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/logout", res));
});

authRouter.get("/me", requireAuth, (req, res) => {
  me(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/me", res));
});

authRouter.post("/complete-profile", requireAuth, (req, res) => {
  completeProfile(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/complete-profile", res));
});

authRouter.get("/providers", (req, res) => {
  listAuthProviders(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/providers", res));
});

authRouter.get("/csrf", (req, res) => {
  csrfToken(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/csrf", res));
});

authRouter.post("/providers/:provider/link", requireAuth, (req, res) => {
  linkAuthProvider(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/providers/:provider/link", res));
});

authRouter.post("/providers/google/signin", oauthStartRateLimit, (req, res) => {
  startGoogleSignIn(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/providers/google/signin", res));
});

authRouter.post("/providers/facebook/signin", oauthStartRateLimit, (req, res) => {
  startFacebookSignIn(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/providers/facebook/signin", res));
});

authRouter.delete("/providers/:provider/unlink", requireAuth, (req, res) => {
  unlinkAuthProvider(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/providers/:provider/unlink", res));
});

authRouter.get("/providers/google/callback", (req, res) => {
  googleOAuthCallback(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/providers/google/callback", res));
});

authRouter.get("/providers/facebook/callback", (req, res) => {
  facebookOAuthCallback(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/providers/facebook/callback", res));
});

authRouter.post("/oauth/exchange", (req, res) => {
  exchangeOAuthCode(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/oauth/exchange", res));
});
