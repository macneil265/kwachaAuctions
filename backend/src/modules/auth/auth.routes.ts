import { Router } from "express";
import {
  authErrorHandler,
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

authRouter.post("/register", (req, res) => {
  register(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/register", res));
});

authRouter.post("/login", (req, res) => {
  login(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/login", res));
});

authRouter.post("/refresh", (req, res) => {
  refresh(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/refresh", res));
});

authRouter.post("/logout", (req, res) => {
  logout(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/logout", res));
});

authRouter.get("/me", requireAuth, (req, res) => {
  me(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/me", res));
});

authRouter.get("/providers", (req, res) => {
  listAuthProviders(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/providers", res));
});

authRouter.post("/providers/:provider/link", requireAuth, (req, res) => {
  linkAuthProvider(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/providers/:provider/link", res));
});

authRouter.post("/providers/google/signin", (req, res) => {
  startGoogleSignIn(req, res).catch((error) => authErrorHandler(error, "/api/v1/auth/providers/google/signin", res));
});

authRouter.post("/providers/facebook/signin", (req, res) => {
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
