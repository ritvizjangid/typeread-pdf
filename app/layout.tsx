export const metadata = { title: "typeread-pdf", description: "Read PDFs by typing them." };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#0f1115", color: "#e6e6e6", fontFamily: "system-ui, sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
