// Public client-safe entry: the contract's types and the screens the routes render. The server reads and commands
// are in "./server".

export type * from './contract';
export { BiddingBoard, type BiddingBoardProps, type BiddingPerms } from './components/bidding-board';
export { ProcessesScreen } from './components/processes-screen';
export { LegalScreen } from './components/legal-screen';
export { PrintBiddingReport } from './components/print-report';
export type { Officer } from './components/dialogs';
export { templateDownloadUrl } from './domain/board';
export { BIDDING_METHODS, CONTRACT_TYPES, defaultBiddingMethodForProcess } from './domain/docx-fill';
