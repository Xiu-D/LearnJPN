import { restoreCopy } from './lib/keep'
import './styles.css'

void restoreCopy().then(() => (import.meta.env.VITE_SELFTEST ? import('./selftest') : import('./start')))
