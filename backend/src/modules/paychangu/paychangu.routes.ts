import { Router } from "express";
import { handlePayChanguWebhook } from "./paychangu.controller";

export const payChanguRouter = Router();

payChanguRouter.post("/webhook", handlePayChanguWebhook);
