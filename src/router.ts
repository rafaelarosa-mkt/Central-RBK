import { createRouter, createWebHistory } from 'vue-router'

const telas = {
  '/': () => import('./views/PainelView.vue'),
  '/producao': () => import('./views/ProducaoView.vue'),
  '/agenda': () => import('./views/AgendaView.vue'),
  '/financeiro': () => import('./views/FinanceiroView.vue'),
  '/contas-a-pagar': () => import('./views/ContasPagarView.vue'),
  '/clientes': () => import('./views/ClientesView.vue'),
}
export function anteciparTela(path: string) {
  const carregar = telas[path as keyof typeof telas]
  if (carregar) void carregar().catch(() => {}) // A navegação pode tentar de novo.
}

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'painel', component: telas['/'], meta: { titulo: 'Painel' } },
    { path: '/producao', name: 'producao', component: telas['/producao'], meta: { titulo: 'Produção' } },
    { path: '/agenda', name: 'agenda', component: telas['/agenda'], meta: { titulo: 'Agenda' } },
    { path: '/financeiro', name: 'financeiro', component: telas['/financeiro'], meta: { titulo: 'Financeiro' } },
    { path: '/contas-a-pagar', name: 'contas-pagar', component: telas['/contas-a-pagar'], meta: { titulo: 'Contas a pagar' } },
    { path: '/clientes', name: 'clientes', component: telas['/clientes'], meta: { titulo: 'Clientes' } },
    { path: '/:p(.*)*', redirect: '/' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})
