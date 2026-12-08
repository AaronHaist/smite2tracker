import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The window loads the built files from app://local, so paths stay relative.
export default defineConfig({
  base: "./",
  plugins: [react()],
});
