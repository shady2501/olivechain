module.exports = {
  networks: {
    // Ganache local (npm run chain, ou Ganache Desktop sur le port 7545)
    development: {
      host: "127.0.0.1",
      port: 7545,
      network_id: "*",
    },
  },

  mocha: {
    timeout: 100000,
  },

  compilers: {
    solc: {
      version: "0.8.20",
      settings: {
        optimizer: { enabled: true, runs: 200 },
        // solc >= 0.8.20 cible "shanghai" par défaut (opcode PUSH0),
        // non supporté par certaines versions de Ganache -> on force "paris".
        evmVersion: "paris",
      },
    },
  },
};
