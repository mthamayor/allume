import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, Outlet, RouterProvider, ScrollRestoration } from 'react-router'
import './styles.css'
import { CommandPaletteProvider } from './components/CommandPalette'
import { Home } from './pages/Home'
import { ToolLayout } from './pages/ToolPage'
import { isReady, tools } from './tools/registry'
import { NotFound } from './pages/NotFound'

function ToolLoading() {
  return <div className="grid flex-1 place-items-center text-muted">Loading tool…</div>
}

function Root() {
  return (
    <CommandPaletteProvider>
      <ScrollRestoration />
      <Outlet />
    </CommandPaletteProvider>
  )
}

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/', element: <Home /> },
      {
        path: '/tools',
        element: <ToolLayout />,
        children: [
          { index: true, element: <Navigate to="/" replace /> },
          // One route per ready tool. Its code is downloaded only when someone opens it.
          ...tools.filter(isReady).map((t) => ({
            path: t.id,
            lazy: async () => ({ Component: (await t.load()).default }),
            HydrateFallback: ToolLoading,
          })),
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
