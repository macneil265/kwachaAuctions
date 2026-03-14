"use client";

import NProgress from "nprogress";
import "nprogress/nprogress.css";

NProgress.configure({ showSpinner: false, trickleSpeed: 120, minimum: 0.15 });

export function startProgress() {
  NProgress.start();
}

export function stopProgress() {
  NProgress.done();
}

