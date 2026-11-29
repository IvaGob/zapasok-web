import { createRoot } from 'react-dom/client';
import App from '../../src/App.jsx';

const { history, location, URLSearchParams } = document.defaultView;
const params = new URLSearchParams(location.search);
history.replaceState(null, '', params.get('path') ?? '/');

createRoot(document.getElementById('root')).render(
  <App initialRole={params.get('role')} />,
);
