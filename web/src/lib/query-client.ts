import { QueryClient } from '@tanstack/react-query';

// 全站共享 QueryClient 单例，避免跨视图缓存割裂，保证待处理等操作后侧栏角标即时同步。
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 0,
    },
  },
});
