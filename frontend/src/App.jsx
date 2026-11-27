import { BrowserRouter } from 'react-router-dom'
import AppRoutes from './routes/AppRoutes'
import DemoStatus from './components/DemoStatus'

function App() {
  return (
    <BrowserRouter>
      <DemoStatus />
      <AppRoutes />
    </BrowserRouter>
  )
}

export default App
