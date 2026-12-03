import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tool SEO nội bộ",
  description: "Công cụ hỗ trợ viết bài chuẩn SEO",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
