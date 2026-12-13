# POS Hardware Integration Guide

## 1. Supported Peripherals

| Device Type | Protocol / Transport | Adapter Implementation | Physical Testing Status |
|---|---|---|---|
| 58mm & 80mm Thermal Printers | ESC/POS over USB / Serial / Print Spooler | `packages/hardware` + `apps/pos-desktop` (`erp:print-receipt`) | Requires physical USB/Serial thermal printer |
| A4 Laser/Inkjet Invoice Printer | Browser/Electron HTML Print Template | `buildPrintableInvoiceHtml` in `packages/hardware` | Ready for standard OS print dialog |
| RJ11 Cash Drawer | ESC/POS kick pulse (`1b700019fa`) | `apps/pos-desktop` (`erp:kick-cash-drawer`) | Requires printer-connected cash drawer |
| USB Barcode Scanners | USB HID Keyboard Wedge (Enter-terminated) | `apps/retail-pos` & `apps/stock-audit` scan inputs | Ready for any USB HID scanner |
| Weighing Scales | RS-232 Serial Weight Stream | `packages/hardware` parser interface | Requires physical RS-232 weighing scale |
| EDC Card Terminals | Provider Cloud/Local Bridge (Pine Labs / Worldline / Paytm / Razorpay) | `packages/payment-engine` (`MOCK` mode active) | Requires certified merchant EDC terminal |

## 2. Electron Desktop Security Boundaries
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`
- Strict IPC allowlist in `apps/pos-desktop/preload.cjs`
- Renderer never accesses Node filesystem or OS serial ports directly.
