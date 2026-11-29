import '@fontsource-variable/inter';
import { BrowserRouter } from 'react-router';
import AuthProvider from './auth/AuthProvider.jsx';
import AppRouter from './routing/AppRouter.jsx';
import './styles/tokens.css';
import './styles/base.css';

export default function App({ initialRole }) {
  return (
    <AuthProvider initialRole={initialRole}>
      <BrowserRouter>
        <AppRouter />
      </BrowserRouter>
    </AuthProvider>
  );
}
