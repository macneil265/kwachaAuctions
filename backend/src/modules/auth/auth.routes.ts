import { Router } from "express";
import { authErrorHandler, login, logout, me, refresh, register } from "./auth.controller";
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
