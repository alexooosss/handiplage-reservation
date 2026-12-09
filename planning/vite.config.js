import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Publié dans le dossier planning/ du site Réservations (même dépôt, même adresse)
  base: "/handiplage-reservation/planning/",
});