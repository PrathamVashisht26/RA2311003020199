export const healthService = {
  checkStatus: async () => ({
    status: 'UP',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  }),
};
