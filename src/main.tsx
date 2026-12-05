import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { PageProof } from './ui/PageProof'

const proof = new URLSearchParams(location.search).has('pages')

createRoot(document.getElementById('root')!).render(<StrictMode>{proof ? <PageProof /> : <App />}</StrictMode>)
