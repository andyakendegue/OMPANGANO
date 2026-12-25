// Compilation et tests du contrat. evmVersion « london » : même jeu d'instructions que la genèse du réseau Besu (londonBlock 0).
import { defineConfig } from 'hardhat/config';
import hardhatEthers from '@nomicfoundation/hardhat-ethers';
import hardhatMocha from '@nomicfoundation/hardhat-mocha';
import hardhatMatchers from '@nomicfoundation/hardhat-ethers-chai-matchers';

const local = { type: 'edr-simulated', chainType: 'l1', hardfork: 'london', initialBaseFeePerGas: 0 };
export default defineConfig({
  plugins: [hardhatEthers, hardhatMocha, hardhatMatchers],
  solidity: { version: '0.8.37', settings: { evmVersion: 'london', optimizer: { enabled: true, runs: 200 } } },
  networks: { default: local, node: local }, // « node » : réseau servi par « hardhat node » (essai-bout-en-bout)
});
