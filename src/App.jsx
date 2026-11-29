import '@fontsource-variable/inter';
import PublicLayout from './layouts/PublicLayout.jsx';
import RoutePlaceholder from './pages/RoutePlaceholder.jsx';
import './styles/tokens.css';
import './styles/base.css';

export default function App() {
  return (
    <PublicLayout>
      <RoutePlaceholder title="ЗапасОк" description="Система обліку запасів" />
    </PublicLayout>
  );
}
