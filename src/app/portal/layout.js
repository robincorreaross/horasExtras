export const metadata = {
  title: 'Minhas Horas • TimeFlow',
  description: 'Portal do colaborador para consulta de banco de horas e lançamento de horas extras',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Minhas Horas',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#090d16',
};

export default function PortalLayout({ children }) {
  return children;
}
