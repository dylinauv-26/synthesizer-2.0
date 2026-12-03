import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './core/conductor.js';
import './styles.css';

createRoot(document.getElementById('root')).render(<App />);
