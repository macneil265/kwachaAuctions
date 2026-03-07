import { Router } from "express";
import { requireAuth } from "../auth/auth.middleware";

export const usersRouter = Router();

usersRouter.get("/me", requireAuth, (req, res) => {
  if (!req.user) {
    res.status(401).json({ status: "error", message: "Unauthorized" });
    return;
  }

  res.json({
    status: "ok",
    data: {
      user: {
        id: req.user.id,
        email: req.user.email,
        name: req.user.name,
        phone: req.user.phone,
        roles: req.user.roles,
        isVerified: Boolean(req.user.is_verified),
      },
    },
  });
});
