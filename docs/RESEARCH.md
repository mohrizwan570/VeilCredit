# Technical research, verified 18 Dec 2026

## Program

- Zama Developer Program Season 6, track Zama pada BNB Privacy Hackathon.
- Submit tutup 15 Jan 2027 23.59 UTC, yaitu 16 Jan 2027 06.59 WIB.
- Target submit internal: 14 Jan 2027 23.59 WIB.
- Deploy wajib BNB Smart Chain testnet, chain ID 97.
- Submission wajib codebase, demo website, dokumentasi, video 3 menit, thread atau artikel X.

## Zama Skills

- Sumber resmi: https://github.com/zama-ai/skills
- Commit terpasang: 7a33f58d3da61639b16f6315ac751c0d5b0b57dc
- Skill terpasang di workspace custom-skills: zama-protocol, zama-solidity, zama-typescript.
- Isi repo diperiksa sebelum dipasang. Tidak ditemukan pola unduhan tersembunyi, eksekusi perintah, atau permintaan seed, cookie, dan private key pada skill.
- Aturan penting dari skill: kontrak memakai `@fhevm/solidity`, token rahasia memakai ERC-7984 OpenZeppelin, klien memakai `@zama-fhe/sdk` dan `@zama-fhe/react-sdk`. Jangan memakai `@zama-fhe/relayer-sdk` yang sudah deprecated.
- Kondisi terenkripsi tidak boleh mengendalikan if, require, atau revert. Gunakan FHE.select.
- Setiap handle baru yang disimpan wajib FHE.allowThis, dan pengguna yang boleh membaca diberi FHE.allow.
- Permit dekripsi harus dibatasi ke kontrak yang dibutuhkan dan masa berlaku pendek.

## Template dan versi

- Template resmi: https://github.com/zama-ai/fhevm-hardhat-template
- Commit template: 6243e615c4d7a82b1ef55c7b6d08bec065902778
- Node mesin v24.22.1, memenuhi syarat template Node 22.23.4 atau lebih baru.
- `@fhevm/solidity` ^0.14.9, `@fhevm/hardhat-plugin-v3` ^0.14.1, Hardhat ^3.20.0, Solidity 0.8.27.
- Baseline template terverifikasi: compile lolos, 3 test FHECounter lolos.
- Sesudah VeilCredit ditambahkan: compile lolos, total 5 test lolos.

## BNB Smart Chain testnet

- Chain ID 97, explorer https://testnet.bscscan.com
- RPC yang merespons eth_chainId 0x61 pada 18 Des 2026: https://data-seed-prebsc-2-s1.bnbchain.org:8545
- RPC data-seed-prebsc-1-s1 timeout pada pemeriksaan yang sama, jadi jangan jadikan satu-satunya RPC.
- Preset SDK resmi: `bscTestnet` dari `@zama-fhe/sdk/chains`, chain ID 97.
- Relayer testnet bersama Zama tidak membutuhkan API key untuk preset testnet. Akses langsung ke https://relayer.testnet.zama.org membalas HTTP 403 dari mesin, jadi integrasi klien wajib diuji lewat SDK, bukan health check manual.
- Kontrak mewarisi ZamaMultiChainConfig, yang memilih konfigurasi dari block.chainid dan mencakup BSC mainnet serta testnet. Deploy tetap hanya ke testnet.

## Alamat registry resmi testnet

Sumber: https://raw.githubusercontent.com/zama-ai/protocol-registry/main/testnet.json

- ACL host: 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36
- FHEVM executor: 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08
- Input verifier: 0xDd378841F0125656b97818d9d371e1027Df4c424
- KMS verifier: 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB
- HCU limit: 0x7bDfa66E82659de3e47C6bc69E97B82f7142441E
- Token wrapper registry: 0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43
- Confidential USDC Mock, cUSDCMock, 6 desimal: 0xbD875FBC6048461f703691793049Da082CeF9e78
- Underlying mock USDC: 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC

Catatan token: registry testnet yang dibaca memuat cUSDCMock, bukan cUSDT. Jangan mengklaim cUSDT resmi di BSC testnet sebelum alamatnya terverifikasi dari registry. Milestone token memakai cUSDCMock resmi atau confidential token mock sendiri yang dilabeli jelas.

## Keputusan desain VeilCredit

- Satuan euint64 dengan 6 desimal, selaras ERC-7984 confidential stablecoin.
- Batas kredit adalah nilai minimum dari 70 persen agunan dan 3 kali arus kas bersih bulanan.
- Arus kas bersih dibatasi nol memakai FHE.select, tanpa cabang plaintext.
- Kelayakan adalah batas kredit minimal 100.000000. Pemohon tidak layak menerima batas nol.
- Draw melebihi batas memindahkan nol, bukan revert, agar hasil tidak bocor.
- Repay dibatasi sisa kewajiban terenkripsi.
- Auditor hanya menerima akses batas kredit dan sisa kewajiban sesudah peminjam memberi izin.
- Metadata tetap publik: alamat, waktu, fungsi yang dipanggil, dan event. Nominal, batas, dan status kelayakan tetap terenkripsi. Ini wajib dijelaskan jujur di dokumentasi dan video.

## Sesi 19 Des 2026, integrasi ERC-7984

- Monitoring resmi: tidak ada perubahan reward, deadline, atau syarat. Season 6 tetap 10.000 cUSDT untuk maks 5 pemenang, submit tutup 15 Jan 2027 23.59 UTC, workshop 22 Des 2026 11.00 CET.
- `@openzeppelin/confidential-contracts` 0.5.3 dipasang. Peer resminya `@fhevm/solidity` 0.11.1, sedangkan proyek memakai 0.14.9, jadi `package.json` memakai npm overrides agar satu versi FHEVM yang dipakai. Compile dan test lolos terhadap 0.14.9, tetapi perbedaan peer ini wajib diingat saat upgrade.
- VeilCredit kini memegang custody pool ERC-7984: `fundPool`, `draw`, dan `repay` memindahkan token rahasia sungguhan dan hanya mengkredit jumlah yang benar-benar berpindah (`transferred` dari token), bukan jumlah yang diminta.
- Perbaikan keamanan: aplikasi ulang ditolak agar saldo kewajiban tidak bisa dihapus, input dibatasi 1e15 base unit sebelum perkalian agar tidak overflow euint64, dan grant auditor didokumentasikan tidak bisa dicabut untuk handle lama.
- `MockConfidentialUSD` adalah mock demo berlabel jelas untuk test lokal, bukan cUSDT dan bukan cUSDCMock resmi.
- cUSDCMock resmi diverifikasi ulang lewat RPC publik BSC testnet 19 Des 2026: chain ID 0x61, nama "Confidential USDC (Mock)", simbol cUSDCMock, 6 desimal. Modul Ignition memakai alamat ini sebagai parameter token bawaan.
- Hasil verifikasi: compile lolos, total 10 test lolos (3 template FHECounter, 7 VeilCredit).
- Langkah berikutnya: frontend React preset bscTestnet mulai 23 Des, atau lebih awal bila kontrak selesai diperkuat. Deploy testnet menunggu faucet tBNB resmi bebas Cloudflare pada fase 1 sampai 7 Jan.
