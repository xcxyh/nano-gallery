import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Nano Banana Gallery',
  description: 'A premium generative art gallery.',
  icons: { icon: { url: '/favicon-v2.png', type: 'image/png', sizes: '48x48' } },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh" suppressHydrationWarning>
      <body>
        {children}
      </body>
    </html>
  );
}
