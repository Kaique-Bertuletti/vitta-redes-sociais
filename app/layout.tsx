import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./painel.css";
import "./hub.css";
import "./presentation.css";
import { PresentationControls } from "./presentation-controls";
import { Navigation } from "./navigation";

export const metadata: Metadata = {
  title: "Vitta Métricas Redes Sociais e Mkt Digital",
  description: "Desempenho do Instagram @vittaemsaopaulo",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="pt-BR" data-theme="light" suppressHydrationWarning>
      <body>
        <Navigation />
        <div className="hub-content">
          <PresentationControls />
          {children}
        </div>
      </body>
    </html>
  );
}

