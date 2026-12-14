export const metadata = {
  title: 'Dark Store | Operations Control Tower',
  description: 'Operations control tower and weekly STORE KPI scorecard',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ar" dir="rtl">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
