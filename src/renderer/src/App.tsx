import { HashRouter, Routes, Route } from 'react-router-dom'
import Flow from './components/Flow'
import Editor from './components/Editor'
import Vault from './components/Vault'
import Lens from './components/Lens'
import Splash from './components/Splash'

function App(): React.JSX.Element {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Flow />} />
        <Route path="/splash" element={<Splash />} />
        <Route path="/editor" element={<Editor />} />
        <Route path="/vault" element={<Vault />} />
        <Route path="/lens" element={<Lens />} />
      </Routes>
    </HashRouter>
  )
}

export default App
