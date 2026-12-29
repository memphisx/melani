import { defineRouter } from '#q-app';
import { createRouter, createWebHashHistory } from 'vue-router';

export default defineRouter(() =>
  createRouter({
    history: createWebHashHistory(),
    routes: [
      {
        path: '/',
        component: () => import('@/layouts/MainLayout.vue'),
        children: [{ path: '', component: () => import('@/pages/EditorPage.vue') }],
      },
    ],
  }),
);
