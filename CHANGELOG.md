# Changelog

## [0.14.1](https://github.com/tomriquier2004-dev/chatisen/compare/v0.14.0...v0.14.1) (2026-12-10)


### Documentation

* **infra:** record that the off-host backup copy is live ([#358](https://github.com/tomriquier2004-dev/chatisen/issues/358)) ([54294f5](https://github.com/tomriquier2004-dev/chatisen/commit/54294f5950b681e74e3ebf92365f55a1ef5c9d85))

## [0.14.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.13.1...v0.14.0) (2026-12-10)


### Fonctionnalités

* **infra:** copy encrypted PostgreSQL backups to a Cloud Storage bucket ([#355](https://github.com/tomriquier2004-dev/chatisen/issues/355)) ([fb87574](https://github.com/tomriquier2004-dev/chatisen/commit/fb875747eb269327e299a757378bedc0e1cfd3e9))


### Documentation

* ajouter la démonstration du PoC IA ([#354](https://github.com/tomriquier2004-dev/chatisen/issues/354)) ([e9e09b4](https://github.com/tomriquier2004-dev/chatisen/commit/e9e09b4ef468e04397f2289921bc029fdcbd3313))
* **report:** final consistency pass on ADR counts, chapter 10 status and deliverables ([#353](https://github.com/tomriquier2004-dev/chatisen/issues/353)) ([9208f87](https://github.com/tomriquier2004-dev/chatisen/commit/9208f87e477ec46bef9de4234e4bf70e565899b7))

## [0.13.1](https://github.com/tomriquier2004-dev/chatisen/compare/v0.13.0...v0.13.1) (2026-12-10)


### Documentation

* **projet:** refresh the deliverables status after the final merges of 10 December ([#351](https://github.com/tomriquier2004-dev/chatisen/issues/351)) ([55c38f5](https://github.com/tomriquier2004-dev/chatisen/commit/55c38f5df6c200357b85b0c031b4f32984a23b1f)), closes [#350](https://github.com/tomriquier2004-dev/chatisen/issues/350)
* **report:** align chapter statuses and stale facts for the final report ([#344](https://github.com/tomriquier2004-dev/chatisen/issues/344)) ([abac341](https://github.com/tomriquier2004-dev/chatisen/commit/abac341b2f66b1cc6bf993c75704d21c0a4cc333))
* **report:** state the TURN relay proof in chapters 1 and 4 ([#349](https://github.com/tomriquier2004-dev/chatisen/issues/349)) ([f2d09bc](https://github.com/tomriquier2004-dev/chatisen/commit/f2d09bc5240f501ff8433d93a40e9c0ac4624d7c))

## [0.13.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.12.0...v0.13.0) (2026-12-10)


### Fonctionnalités

* **data:** analyse usage and operations data from production ([#306](https://github.com/tomriquier2004-dev/chatisen/issues/306)) ([12e75b4](https://github.com/tomriquier2004-dev/chatisen/commit/12e75b4006fc4c28683231ff687ab5539b6f4b2e))
* **web:** land on a home page after sign-in instead of a conversation ([#341](https://github.com/tomriquier2004-dev/chatisen/issues/341)) ([58bdfd8](https://github.com/tomriquier2004-dev/chatisen/commit/58bdfd861a53d8eb1a7a2f6062fdb9115b0bc331))


### Corrections

* **api:** resume call timers after an API restart so calls are not left stuck ([#291](https://github.com/tomriquier2004-dev/chatisen/issues/291)) ([f03c91b](https://github.com/tomriquier2004-dev/chatisen/commit/f03c91b98cc81160687666d750742c4554fbecd0))
* **infra:** stop coturn from announcing the example relay address ([#328](https://github.com/tomriquier2004-dev/chatisen/issues/328)) ([50d90ad](https://github.com/tomriquier2004-dev/chatisen/commit/50d90ad2bf2475a4afdc3a1ad7fd11fa4e6503f4))
* **web:** call setInterval on globalThis so call quality sampling starts ([#272](https://github.com/tomriquier2004-dev/chatisen/issues/272)) ([a7c5dc3](https://github.com/tomriquier2004-dev/chatisen/commit/a7c5dc3e34fc1168b54b200a61dcd696f55fc353))


### Documentation

* **adr:** record the infra review of ADR-0006, 0015, 0017, 0019 and 0024 ([#324](https://github.com/tomriquier2004-dev/chatisen/issues/324)) ([410951d](https://github.com/tomriquier2004-dev/chatisen/commit/410951d20570af87c667562a3b612fd4e1da5ef5)), closes [#323](https://github.com/tomriquier2004-dev/chatisen/issues/323)
* **infra:** finish report chapters 9 and 11 ([#285](https://github.com/tomriquier2004-dev/chatisen/issues/285)) ([9c85981](https://github.com/tomriquier2004-dev/chatisen/commit/9c859818d924ce0d75d2f3a2bb95680d3b6dddd4))
* **infra:** record the infra review of the STRIDE model ([#293](https://github.com/tomriquier2004-dev/chatisen/issues/293)) ([089e605](https://github.com/tomriquier2004-dev/chatisen/commit/089e605ed97fa76e094b9780a5e4cce47447b7ad))
* **infra:** update report chapter 9 with the TURN relay proof, the Trivy extension and the ADR reviews ([#331](https://github.com/tomriquier2004-dev/chatisen/issues/331)) ([0f3fa4e](https://github.com/tomriquier2004-dev/chatisen/commit/0f3fa4e7fad0b9ed1e08afae91d255c770ecea60)), closes [#330](https://github.com/tomriquier2004-dev/chatisen/issues/330)
* **messagerie:** record the messaging review of the STRIDE model ([#312](https://github.com/tomriquier2004-dev/chatisen/issues/312)) ([7017121](https://github.com/tomriquier2004-dev/chatisen/commit/7017121695ec3de811917ace06b654bb5039f5fe))
* **projet:** align the deliverables status with the merges of 10 December ([#314](https://github.com/tomriquier2004-dev/chatisen/issues/314)) ([48fa780](https://github.com/tomriquier2004-dev/chatisen/commit/48fa780c9288f36a7852f99ebc4e8de2f2d60083)), closes [#313](https://github.com/tomriquier2004-dev/chatisen/issues/313)
* **projet:** bring the deliverables status and the realtime events up to date ([#336](https://github.com/tomriquier2004-dev/chatisen/issues/336)) ([5dd8d5b](https://github.com/tomriquier2004-dev/chatisen/commit/5dd8d5b763c749b2adcf0b208e46d6fa1c3a994a))
* **projet:** refresh the deliverables status on 10 December ([#309](https://github.com/tomriquier2004-dev/chatisen/issues/309)) ([fd30904](https://github.com/tomriquier2004-dev/chatisen/commit/fd30904820ae5931edb4445404a11ef18972d8d3))
* **projet:** replace the STRIDE workshop with an asynchronous review ([#281](https://github.com/tomriquier2004-dev/chatisen/issues/281)) ([4e983b3](https://github.com/tomriquier2004-dev/chatisen/commit/4e983b34fc012268fcc7ffdcaeea965805b44b5f))
* **projet:** update the README state, structure and stack statement ([#339](https://github.com/tomriquier2004-dev/chatisen/issues/339)) ([5b51c72](https://github.com/tomriquier2004-dev/chatisen/commit/5b51c72d36fdfe746f81cc8f4f0435956847debb))
* **report:** add a synthesis to chapter 10 and fill the Flex review row ([#295](https://github.com/tomriquier2004-dev/chatisen/issues/295)) ([953e1b2](https://github.com/tomriquier2004-dev/chatisen/commit/953e1b2c9cfa105e198f353f491634c948d8b7fe))
* **report:** add an asynchronous review aid for the STRIDE model in chapter 10 ([#278](https://github.com/tomriquier2004-dev/chatisen/issues/278)) ([4aaec97](https://github.com/tomriquier2004-dev/chatisen/commit/4aaec974167aae3d1938eda64d6dda8dd839b254))
* **report:** align chapter 1 with chapter 8 on calls, microphone and quality collection ([#318](https://github.com/tomriquier2004-dev/chatisen/issues/318)) ([b7eb1c7](https://github.com/tomriquier2004-dev/chatisen/commit/b7eb1c75f4bc466f41f6e69de3f0d8dbdd6d7d5e))
* **report:** draft chapter 7 on implementation and integration ([#276](https://github.com/tomriquier2004-dev/chatisen/issues/276)) ([d16ea63](https://github.com/tomriquier2004-dev/chatisen/commit/d16ea63d987edcad9e7874f63b02440bf6c1f687))
* **report:** integrate Mathys report sections ([#297](https://github.com/tomriquier2004-dev/chatisen/issues/297)) ([18c8643](https://github.com/tomriquier2004-dev/chatisen/commit/18c86438937b833388343ac8e417926f005d1394))
* **report:** integrate the candidate threats N1 to N6 into chapter 10 ([#289](https://github.com/tomriquier2004-dev/chatisen/issues/289)) ([7ce512a](https://github.com/tomriquier2004-dev/chatisen/commit/7ce512ab10a11e3c0ac65ceee68c8941523a2e38))
* **report:** make chapters 5, 7, 8 and 12 ready for the oral defence ([#287](https://github.com/tomriquier2004-dev/chatisen/issues/287)) ([9093342](https://github.com/tomriquier2004-dev/chatisen/commit/90933421009bd5e8dcb26a5679ad8a7c53b94387)), closes [#286](https://github.com/tomriquier2004-dev/chatisen/issues/286)
* **report:** restore the Flex review row and correct T1 and stale points in chapter 10 ([#333](https://github.com/tomriquier2004-dev/chatisen/issues/333)) ([0c84eac](https://github.com/tomriquier2004-dev/chatisen/commit/0c84eac080ca9b8602e585756ebe3fd4651664b5))
* **reports:** record a real call relayed by TURN between two networks ([#329](https://github.com/tomriquier2004-dev/chatisen/issues/329)) ([44a2565](https://github.com/tomriquier2004-dev/chatisen/commit/44a25658897d51da0aee16dea2092fb7164a51be))
* **report:** state the Microsoft sign-in limit for ISEN accounts in chapter 10 ([#321](https://github.com/tomriquier2004-dev/chatisen/issues/321)) ([40f036c](https://github.com/tomriquier2004-dev/chatisen/commit/40f036cdd1076ec0c5d65b2e036054b84860d71e)), closes [#320](https://github.com/tomriquier2004-dev/chatisen/issues/320)
* **report:** write chapter 1 on requirements analysis and specification ([#310](https://github.com/tomriquier2004-dev/chatisen/issues/310)) ([9a2e8ed](https://github.com/tomriquier2004-dev/chatisen/commit/9a2e8ed147a3023dab59181b15214b15ea37ddf8))
* **report:** write chapter 13 on documentation and the final demonstration ([#337](https://github.com/tomriquier2004-dev/chatisen/issues/337)) ([0d2f9b8](https://github.com/tomriquier2004-dev/chatisen/commit/0d2f9b81fc39477f3f421265136cd6fced95c837))
* **report:** write chapter 2 on functional and non-functional constraints ([#316](https://github.com/tomriquier2004-dev/chatisen/issues/316)) ([894a8d8](https://github.com/tomriquier2004-dev/chatisen/commit/894a8d844fb56d0d477fdb622d24a8d007bfa41a))
* **report:** write chapter 4 comparing the candidate solutions ([#322](https://github.com/tomriquier2004-dev/chatisen/issues/322)) ([82b00e8](https://github.com/tomriquier2004-dev/chatisen/commit/82b00e83ed9f084016be47c0f344eaa85986ed44))
* **security:** compléter la relecture du domaine Appels ([#342](https://github.com/tomriquier2004-dev/chatisen/issues/342)) ([97d4e47](https://github.com/tomriquier2004-dev/chatisen/commit/97d4e479e42f20853785c11077c6de896f469f4d))

## [0.12.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.11.0...v0.12.0) (2026-12-04)


### Fonctionnalités

* **api:** expose HTTP request and message:send metrics as SLIs ([#261](https://github.com/tomriquier2004-dev/chatisen/issues/261)) ([f493d74](https://github.com/tomriquier2004-dev/chatisen/commit/f493d74b593fd8fd19cd488ddc66f9c9c4ee47b5))
* **infra:** add SLO rules, multi-window multi-burn-rate alerts and promtool tests ([#262](https://github.com/tomriquier2004-dev/chatisen/issues/262)) ([db3f8cb](https://github.com/tomriquier2004-dev/chatisen/commit/db3f8cb77d54b9658c88409efa335287465a54b1))


### Performances

* **infra:** measure the PostgreSQL pool size and make it configurable ([#268](https://github.com/tomriquier2004-dev/chatisen/issues/268)) ([db886cd](https://github.com/tomriquier2004-dev/chatisen/commit/db886cddfb2e1385117772fc5422f09f0019afb8))


### Documentation

* **infra:** record ADR-0025 deployment trials and accept the ADR ([#274](https://github.com/tomriquier2004-dev/chatisen/issues/274)) ([10a75e8](https://github.com/tomriquier2004-dev/chatisen/commit/10a75e8452bc43651ab41653d965f215eace7322))
* **infra:** record the first CI deployments and production checks ([#257](https://github.com/tomriquier2004-dev/chatisen/issues/257)) ([91414e8](https://github.com/tomriquier2004-dev/chatisen/commit/91414e89e92933a24915b3a5e9a667231e292959))
* **report:** draft chapters 5, 8 and 12 of the final report ([#265](https://github.com/tomriquier2004-dev/chatisen/issues/265)) ([00804ec](https://github.com/tomriquier2004-dev/chatisen/commit/00804ecb66d12d548a9a168f123d8b2671814ae8))
* **report:** propose who writes and reviews each chapter of the final report ([#233](https://github.com/tomriquier2004-dev/chatisen/issues/233)) ([e1769cf](https://github.com/tomriquier2004-dev/chatisen/commit/e1769cf0940bb2ca2fdafbe8918703f4d75530df))
* **reports:** add the load test run from inside the project ([#270](https://github.com/tomriquier2004-dev/chatisen/issues/270)) ([51693e8](https://github.com/tomriquier2004-dev/chatisen/commit/51693e8b1ec41280a2e9af76f6692fdf21b70383))

## [0.11.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.10.0...v0.11.0) (2026-12-03)


### Fonctionnalités

* **realtime:** show typing, online presence and read receipts ([#254](https://github.com/tomriquier2004-dev/chatisen/issues/254)) ([82cc5cd](https://github.com/tomriquier2004-dev/chatisen/commit/82cc5cd113bf6cbcc3fa7ad1cb4612ac6daf5c43))
* **web:** make the client usable on phones and polish the messaging screens ([#235](https://github.com/tomriquier2004-dev/chatisen/issues/235)) ([12693e6](https://github.com/tomriquier2004-dev/chatisen/commit/12693e6678fc41a78629196ae546a760f4762e2d))


### Documentation

* **report:** draft the STRIDE threat model and proposed SEC requirements in chapter 10 ([#238](https://github.com/tomriquier2004-dev/chatisen/issues/238)) ([3d49d35](https://github.com/tomriquier2004-dev/chatisen/commit/3d49d35d3aa1968ec3305bb27e1c39fa5d1e0a5d))

## [0.10.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.9.0...v0.10.0) (2026-12-03)


### Fonctionnalités

* **infra:** resize the TURN VM to e2-medium ([#252](https://github.com/tomriquier2004-dev/chatisen/issues/252)) ([aa74078](https://github.com/tomriquier2004-dev/chatisen/commit/aa740780a580eb1ebd827c1b1aaed07f581f3d29))


### Documentation

* **adr:** add ADR-0015 on security pipeline blocking thresholds and exception policy ([#239](https://github.com/tomriquier2004-dev/chatisen/issues/239)) ([2c97b1c](https://github.com/tomriquier2004-dev/chatisen/commit/2c97b1c5972f89c44b07c1634c51ee33ef9632f2))
* **infra:** align hosting documentation with Google Cloud ([#241](https://github.com/tomriquier2004-dev/chatisen/issues/241)) ([05b4644](https://github.com/tomriquier2004-dev/chatisen/commit/05b4644f759ac310d50d4bdaf8f4cae833c8fd4c))
* **infra:** describe the current GCP architecture ([#244](https://github.com/tomriquier2004-dev/chatisen/issues/244)) ([e96cfe9](https://github.com/tomriquier2004-dev/chatisen/commit/e96cfe937bcc68316da5c98f02bcc3918ec31a7a))
* **infra:** disable docker-proxy on the TURN VM ([#248](https://github.com/tomriquier2004-dev/chatisen/issues/248)) ([2d3f227](https://github.com/tomriquier2004-dev/chatisen/commit/2d3f22787c9526c69db64647383d61ade6c6f73b))
* **infra:** refresh deliverables status and supervision, sign-in and deploy docs ([#250](https://github.com/tomriquier2004-dev/chatisen/issues/250)) ([8e66ab2](https://github.com/tomriquier2004-dev/chatisen/commit/8e66ab2c58d4bdc098963b4a7017fe1406aa12f6))

## [0.9.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.8.0...v0.9.0) (2026-12-03)


### Fonctionnalités

* **infra:** expose Grafana and Prometheus through Caddy ([#215](https://github.com/tomriquier2004-dev/chatisen/issues/215)) ([3339028](https://github.com/tomriquier2004-dev/chatisen/commit/333902800b03fb9b17e706e95ddbbb3662ce24da))
* **infra:** put the web VM behind a regional passthrough load balancer ([#223](https://github.com/tomriquier2004-dev/chatisen/issues/223)) ([d555690](https://github.com/tomriquier2004-dev/chatisen/commit/d555690c587d2fbf5e686d3c5bb4761087a27275))
* **shared:** machine-readable Socket.IO contract (AsyncAPI) and CI drift check for API specs ([#216](https://github.com/tomriquier2004-dev/chatisen/issues/216)) ([bb819de](https://github.com/tomriquier2004-dev/chatisen/commit/bb819de46d6b5911c6853e5acd0aafbf9203ba43))


### Corrections

* **infra:** add CSP and X-Frame-Options, raise HSTS to 6 months and return 413 on large API bodies ([#206](https://github.com/tomriquier2004-dev/chatisen/issues/206)) ([67e8bf0](https://github.com/tomriquier2004-dev/chatisen/commit/67e8bf013dfe3b50c56c9f520e7ca1c912723b66))
* **infra:** fail fast in restore.sh and record the restore exercise ([#221](https://github.com/tomriquier2004-dev/chatisen/issues/221)) ([d5407ad](https://github.com/tomriquier2004-dev/chatisen/commit/d5407ad308e4ab1114ba419e1726c3665270c0a7))
* **infra:** keep Prometheus private ([#228](https://github.com/tomriquier2004-dev/chatisen/issues/228)) ([33dae7f](https://github.com/tomriquier2004-dev/chatisen/commit/33dae7f0cb890811a8feaeb2c51bbf20acd56f41))
* **infra:** refuse to deploy over a commit that is not on main ([#225](https://github.com/tomriquier2004-dev/chatisen/issues/225)) ([391ba33](https://github.com/tomriquier2004-dev/chatisen/commit/391ba33371464723862f3308e6ef554a29499076))
* **infra:** turn the web load balancer on by default after the switchover ([#231](https://github.com/tomriquier2004-dev/chatisen/issues/231)) ([b492880](https://github.com/tomriquier2004-dev/chatisen/commit/b492880c1e6f365f160b4eb010c3c8aaf7ec626c))


### Documentation

* align the READMEs, ADRs and architecture with the state of 2026-12-02 ([#208](https://github.com/tomriquier2004-dev/chatisen/issues/208)) ([aaf9a4e](https://github.com/tomriquier2004-dev/chatisen/commit/aaf9a4e6ebf905540166b468fb9cfc1f827374f9))
* **report:** write chapters 9 and 11 ([#212](https://github.com/tomriquier2004-dev/chatisen/issues/212)) ([cdae197](https://github.com/tomriquier2004-dev/chatisen/commit/cdae197ffe3366b8ed0853b22daee7c2163b10e4))

## [0.8.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.7.0...v0.8.0) (2026-12-02)


### Fonctionnalités

* **api:** enforce password composition rules on sign-up ([#202](https://github.com/tomriquier2004-dev/chatisen/issues/202)) ([b32b683](https://github.com/tomriquier2004-dev/chatisen/commit/b32b683dd3ba9d06aaef9d9f94049a717aee4a7c))

## [0.7.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.6.0...v0.7.0) (2026-12-02)


### Fonctionnalités

* **observability:** alert on API outages ([#188](https://github.com/tomriquier2004-dev/chatisen/issues/188)) ([a0971af](https://github.com/tomriquier2004-dev/chatisen/commit/a0971afa3140611f1712d2eba6b005f42f5bf429))


### Corrections

* **coturn:** make the deployment work (tmpfs ownership, secret permissions, healthcheck, scrape protocol) ([#203](https://github.com/tomriquier2004-dev/chatisen/issues/203)) ([1ba2cc2](https://github.com/tomriquier2004-dev/chatisen/commit/1ba2cc25a283883ff2b1b298f6a7d9da62a00431))
* **infra:** pass the Microsoft sign-in variables to the API in the production Compose ([#198](https://github.com/tomriquier2004-dev/chatisen/issues/198)) ([f7cc8ef](https://github.com/tomriquier2004-dev/chatisen/commit/f7cc8efb0044f4ffc9ef026d6e90dc9b9dcf09e0))
* **infra:** refuse direct connections to Cloud SQL ([#189](https://github.com/tomriquier2004-dev/chatisen/issues/189)) ([4e28d61](https://github.com/tomriquier2004-dev/chatisen/commit/4e28d61bb3fd2e1b196abcdf395c9e534523ad84))


### Documentation

* **infra:** record the port 22 closure proof after removing default-allow-ssh ([#195](https://github.com/tomriquier2004-dev/chatisen/issues/195)) ([eca38b0](https://github.com/tomriquier2004-dev/chatisen/commit/eca38b0248114d1da83ec764ac9ecf78078e3d2d))
* **reports:** record the infrastructure tests of 2026-12-02 and add the k6 load test script ([#200](https://github.com/tomriquier2004-dev/chatisen/issues/200)) ([f7d4798](https://github.com/tomriquier2004-dev/chatisen/commit/f7d47984c801a99581112dbe16475894ab40cdd1))
* **reports:** record the switchover of the production database to Cloud SQL ([#196](https://github.com/tomriquier2004-dev/chatisen/issues/196)) ([94cb138](https://github.com/tomriquier2004-dev/chatisen/commit/94cb138b0ffaf75ff870aa9e8a0ff80ad8959d44))

## [0.6.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.5.0...v0.6.0) (2026-12-02)


### Fonctionnalités

* **infra:** add a Compose override to run the API on Cloud SQL ([#180](https://github.com/tomriquier2004-dev/chatisen/issues/180)) ([1281c92](https://github.com/tomriquier2004-dev/chatisen/commit/1281c92d77d8c5a63fd915ace9a4ff4ada086ef0))
* **infra:** add Cloud SQL instance with private IP ([#175](https://github.com/tomriquier2004-dev/chatisen/issues/175)) ([836067a](https://github.com/tomriquier2004-dev/chatisen/commit/836067ae5df24208a22df8cde5f4c1b0a1e78abc))
* **infra:** add Terraform skeleton importing existing GCP resources ([#161](https://github.com/tomriquier2004-dev/chatisen/issues/161)) ([64a3be8](https://github.com/tomriquier2004-dev/chatisen/commit/64a3be876b9634a456f9c6ef51125793575232a9))
* **infra:** describe the dedicated coturn VM in Terraform ([#186](https://github.com/tomriquier2004-dev/chatisen/issues/186)) ([bb1a3bf](https://github.com/tomriquier2004-dev/chatisen/commit/bb1a3bf45c5487fe52f3ed5d913014a5459451e4))
* **infra:** link the API to the observability network on the VM ([#167](https://github.com/tomriquier2004-dev/chatisen/issues/167)) ([2605a70](https://github.com/tomriquier2004-dev/chatisen/commit/2605a70c7918acd076b29af6f0d6289f65fc4613))
* **infra:** manage default firewall rules, IAP SSH and the VM service account ([#171](https://github.com/tomriquier2004-dev/chatisen/issues/171)) ([36a3f5a](https://github.com/tomriquier2004-dev/chatisen/commit/36a3f5a25d6189a0cd5acdc9868b3f0b5c898cfa))


### Corrections

* **ci:** exempt Dependabot PRs from PR hygiene by author instead of actor ([#139](https://github.com/tomriquier2004-dev/chatisen/issues/139)) ([ad70134](https://github.com/tomriquier2004-dev/chatisen/commit/ad7013422681ea8c9ee67077a9a508c9d48f85e1)), closes [#138](https://github.com/tomriquier2004-dev/chatisen/issues/138)
* **infra:** apply security updates to the api, web and backup images ([#178](https://github.com/tomriquier2004-dev/chatisen/issues/178)) ([7491c1d](https://github.com/tomriquier2004-dev/chatisen/commit/7491c1dccc21364f3277536c74bcbba5586d9181))
* **infra:** pass the TURN secret and URLs to the API in the production Compose ([#159](https://github.com/tomriquier2004-dev/chatisen/issues/159)) ([5abdda2](https://github.com/tomriquier2004-dev/chatisen/commit/5abdda23dd9acdc95e2bc79b8a733b2ec3c0548a))


### Documentation

* **adr:** record that the J1 images are published and public ([#155](https://github.com/tomriquier2004-dev/chatisen/issues/155)) ([86a314f](https://github.com/tomriquier2004-dev/chatisen/commit/86a314f348e7109551f6ca263693fc08c472aabf))
* **architecture:** complete the architecture document requested by the supervisor ([#173](https://github.com/tomriquier2004-dev/chatisen/issues/173)) ([84ce24e](https://github.com/tomriquier2004-dev/chatisen/commit/84ce24e48d131c67a53826ee50bfcf0b5fceef31))
* **architecture:** record Cloud NAT as the outbound path in the validated target view ([#145](https://github.com/tomriquier2004-dev/chatisen/issues/145)) ([198bcd6](https://github.com/tomriquier2004-dev/chatisen/commit/198bcd659b3f92a4e9daf7a6856daf2fde2e997d))
* **deliverables:** set status to in progress where evidence exists ([#157](https://github.com/tomriquier2004-dev/chatisen/issues/157)) ([df6b30c](https://github.com/tomriquier2004-dev/chatisen/commit/df6b30c708b8bfa3f297dde47360c5d513c4e666))
* **reports:** inventory the GCP resources created by hand ([#165](https://github.com/tomriquier2004-dev/chatisen/issues/165)) ([51feb0b](https://github.com/tomriquier2004-dev/chatisen/commit/51feb0b21f03da9ea69bd33f0bf00b742816ee91))
* **reports:** record the J1 deployment proofs and update ADR-0022 and the supervisor notes ([#163](https://github.com/tomriquier2004-dev/chatisen/issues/163)) ([590b06d](https://github.com/tomriquier2004-dev/chatisen/commit/590b06d94c5d8c38ce7242cb912ea7683e5c375d))
* **reports:** record the SSH via IAP, closed ports and rollback proofs ([#169](https://github.com/tomriquier2004-dev/chatisen/issues/169)) ([d7a8430](https://github.com/tomriquier2004-dev/chatisen/commit/d7a84305bd0ddf1e7d4966e2dd1dfced96bb610f))

## [0.5.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.4.0...v0.5.0) (2026-11-26)


### Fonctionnalités

* **api:** add Microsoft Entra ID sign-in ([#137](https://github.com/tomriquier2004-dev/chatisen/issues/137)) ([05f6988](https://github.com/tomriquier2004-dev/chatisen/commit/05f69888f99bb89503a89061501bf0bd87c2ee08))
* **calls:** implement 1-1 WebRTC calls and quality observability ([#124](https://github.com/tomriquier2004-dev/chatisen/issues/124)) ([58d81b7](https://github.com/tomriquier2004-dev/chatisen/commit/58d81b7bd7adac271f22e9701131f6e08cf7b87c))


### Documentation

* **adr:** propose ADR-0017 Cloud SQL for PostgreSQL and record prof guidance ([#135](https://github.com/tomriquier2004-dev/chatisen/issues/135)) ([68ab3ea](https://github.com/tomriquier2004-dev/chatisen/commit/68ab3ea501ce7d4b558093151574ae4d828eda64))
* **adr:** propose ADR-0018 and align ADR-0012, ADR-0016, README and report ([#131](https://github.com/tomriquier2004-dev/chatisen/issues/131)) ([ff122f4](https://github.com/tomriquier2004-dev/chatisen/commit/ff122f40557a57fbbd139db394b57bb273afe1cc))
* **adr:** propose ADR-0021 IAM identities instead of Secret Manager ([#141](https://github.com/tomriquier2004-dev/chatisen/issues/141)) ([a4c3070](https://github.com/tomriquier2004-dev/chatisen/commit/a4c30703731ea76f5e6949e12726309786ba13c7))
* **architecture:** add network flows, J1 and target views, align coturn and hosting ([#126](https://github.com/tomriquier2004-dev/chatisen/issues/126)) ([e81dcaa](https://github.com/tomriquier2004-dev/chatisen/commit/e81dcaaf38bf43073498898010935309d6cd0b78))
* **architecture:** record load balancer and Terraform decisions ([#130](https://github.com/tomriquier2004-dev/chatisen/issues/130)) ([727299e](https://github.com/tomriquier2004-dev/chatisen/commit/727299e88f1f1984e4dacb7ead651fd28ac13660))

## [0.4.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.3.0...v0.4.0) (2026-11-25)


### Fonctionnalités

* **appels:** add quality anomaly analysis PoC ([#110](https://github.com/tomriquier2004-dev/chatisen/issues/110)) ([9ae32b5](https://github.com/tomriquier2004-dev/chatisen/commit/9ae32b571ab5d0857bd0b408128f9f20de2a47ac))
* **appels:** secure call quality sample ingestion ([#109](https://github.com/tomriquier2004-dev/chatisen/issues/109)) ([9312280](https://github.com/tomriquier2004-dev/chatisen/commit/9312280de2891dd250bdf1030c121104fa5ce19c))
* **infra:** add Caddy entry point, ports test and VM runbook ([#106](https://github.com/tomriquier2004-dev/chatisen/issues/106)) ([b488544](https://github.com/tomriquier2004-dev/chatisen/commit/b4885446bce018acb2654d44505a4a8557b45bc2))
* **web:** add a light/dark theme toggle that follows the system by default ([#104](https://github.com/tomriquier2004-dev/chatisen/issues/104)) ([100b03c](https://github.com/tomriquier2004-dev/chatisen/commit/100b03cef0f87f4d26dd91c31b2723bfc89dff2b))


### Documentation

* **appels:** add WebRTC and Socket.IO ADRs ([#108](https://github.com/tomriquier2004-dev/chatisen/issues/108)) ([f6306cc](https://github.com/tomriquier2004-dev/chatisen/commit/f6306cc285772991260e7c1cd91161bce7915ab2))
* **infra:** record ports and TLS proofs, document IAP SSH restriction ([#113](https://github.com/tomriquier2004-dev/chatisen/issues/113)) ([c39b4e0](https://github.com/tomriquier2004-dev/chatisen/commit/c39b4e02dbba6546ad8eed0f9ad08677468b5608))

## [0.3.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.2.0...v0.3.0) (2026-11-23)


### Fonctionnalités

* **api:** add conversations and group membership endpoints ([#67](https://github.com/tomriquier2004-dev/chatisen/issues/67)) ([ac66477](https://github.com/tomriquier2004-dev/chatisen/commit/ac66477c0b95c522b66f89c2caf953b73671351f))
* **api:** add last message preview, read receipts and role changes ([#92](https://github.com/tomriquier2004-dev/chatisen/issues/92)) ([0ca88f3](https://github.com/tomriquier2004-dev/chatisen/commit/0ca88f32eb2b2034a1330bf0376f283798254650))
* **api:** add PostgreSQL schema, migrations and readiness probe ([#59](https://github.com/tomriquier2004-dev/chatisen/issues/59)) ([e480979](https://github.com/tomriquier2004-dev/chatisen/commit/e48097998c0a77558e811c80f22ced1b46e26c79))
* **api:** add registration, login, refresh rotation and logout ([#64](https://github.com/tomriquier2004-dev/chatisen/issues/64)) ([b79732e](https://github.com/tomriquier2004-dev/chatisen/commit/b79732e0f92edd562bad2c30b77c912b3e50a98a))
* **api:** add Socket.IO messaging with history and Redis adapter ([#70](https://github.com/tomriquier2004-dev/chatisen/issues/70)) ([c895925](https://github.com/tomriquier2004-dev/chatisen/commit/c895925d1fb9b00dd10fa6892873b3b49f01da77))
* **api:** keep Socket.IO rooms in sync with membership changes ([#75](https://github.com/tomriquier2004-dev/chatisen/issues/75)) ([facd940](https://github.com/tomriquier2004-dev/chatisen/commit/facd940822cfad9111bff565589a96602b300dc0))
* **api:** rate limit authentication and user search ([#86](https://github.com/tomriquier2004-dev/chatisen/issues/86)) ([21141da](https://github.com/tomriquier2004-dev/chatisen/commit/21141daa3c498508362228b312d39d30b3343e70))
* **api:** rate limit Socket.IO messages and connections per user ([#100](https://github.com/tomriquier2004-dev/chatisen/issues/100)) ([02e5cae](https://github.com/tomriquier2004-dev/chatisen/commit/02e5cae8f9844d082bda72268ba489d6c32a3d99))
* **web:** add API client, in-memory session and typed Socket.IO client ([#85](https://github.com/tomriquier2004-dev/chatisen/issues/85)) ([47ca1bc](https://github.com/tomriquier2004-dev/chatisen/commit/47ca1bcb3226a1ce79060857aae47575d6d99354))
* **web:** add chat view with live messages, history and reconnection ([#89](https://github.com/tomriquier2004-dev/chatisen/issues/89)) ([f300565](https://github.com/tomriquier2004-dev/chatisen/commit/f30056533a83d8a0fd51af43db8e9e6f7f5a29e5))
* **web:** add conversation list, creation and group member management ([#93](https://github.com/tomriquier2004-dev/chatisen/issues/93)) ([9b1f447](https://github.com/tomriquier2004-dev/chatisen/commit/9b1f447bf90d9102d5042f4975fdca06e4394f1f))
* **web:** add sign-up and sign-in screens ([#87](https://github.com/tomriquier2004-dev/chatisen/issues/87)) ([21fbe56](https://github.com/tomriquier2004-dev/chatisen/commit/21fbe5612359f62e7753070836a7eeddc9ece339))


### Corrections

* **api:** keep users signed in when two refreshes race ([#84](https://github.com/tomriquier2004-dev/chatisen/issues/84)) ([8c25678](https://github.com/tomriquier2004-dev/chatisen/commit/8c2567899c777e928c73cb85474e925f429bf9c5))
* **api:** map each 4xx status to its error code ([#82](https://github.com/tomriquier2004-dev/chatisen/issues/82)) ([06494f8](https://github.com/tomriquier2004-dev/chatisen/commit/06494f886d423a604ee44ce94204ad7fd14a6754))
* **api:** refuse development defaults on exposed hosts and default cookies to Secure ([#96](https://github.com/tomriquier2004-dev/chatisen/issues/96)) ([5796f05](https://github.com/tomriquier2004-dev/chatisen/commit/5796f05b3865e0715a1cb55f33338d971a7c22e3))
* **api:** scope clientMsgId idempotence to the sender ([#83](https://github.com/tomriquier2004-dev/chatisen/issues/83)) ([b27bf12](https://github.com/tomriquier2004-dev/chatisen/commit/b27bf12766095963faef8af767d23189553e9008))
* **infra:** make the restore test portable to macOS ([#95](https://github.com/tomriquier2004-dev/chatisen/issues/95)) ([37dc66f](https://github.com/tomriquier2004-dev/chatisen/commit/37dc66fde66b08d00c96d9597753da288d1e6d33))
* **infra:** require explicit confirmation before restoring a database ([#94](https://github.com/tomriquier2004-dev/chatisen/issues/94)) ([21c7c9e](https://github.com/tomriquier2004-dev/chatisen/commit/21c7c9e0ac2c0f44ae871289a6b9536b6acc9ef3))
* **web:** reload the conversation list after a reconnection ([#99](https://github.com/tomriquier2004-dev/chatisen/issues/99)) ([8ac4635](https://github.com/tomriquier2004-dev/chatisen/commit/8ac4635d44833e607d6184efe42583b02b49d0f9))


### Documentation

* **adr:** record foundation decisions (client, server, contracts, data, sessions, message order) ([#90](https://github.com/tomriquier2004-dev/chatisen/issues/90)) ([89e053b](https://github.com/tomriquier2004-dev/chatisen/commit/89e053b510a476f9a30d37df4184c2a174ea987f))
* **infra:** propose ADR-0012 on deployment and hosting ([#76](https://github.com/tomriquier2004-dev/chatisen/issues/76)) ([69c428d](https://github.com/tomriquier2004-dev/chatisen/commit/69c428ddc5e511da440bfa1e90cfb2612f89f3f9))
* **infra:** record GCP project setup in ADR-0012 ([#101](https://github.com/tomriquier2004-dev/chatisen/issues/101)) ([ab9ddd0](https://github.com/tomriquier2004-dev/chatisen/commit/ab9ddd09242640cab3876f589b8722a71c1c766d))

## [0.2.0](https://github.com/tomriquier2004-dev/chatisen/compare/v0.1.0...v0.2.0) (2026-11-23)


### Fonctionnalités

* **api:** add minimal Fastify server with liveness probe ([#49](https://github.com/tomriquier2004-dev/chatisen/issues/49)) ([c7d2fc9](https://github.com/tomriquier2004-dev/chatisen/commit/c7d2fc9ed8a2dce6a36ca78c74494f5595ebff64))
* **shared:** add shared contracts package with error format and health schema ([#48](https://github.com/tomriquier2004-dev/chatisen/issues/48)) ([1147795](https://github.com/tomriquier2004-dev/chatisen/commit/1147795a40640a0c0ffa283da445437212a0b033))
* **web:** add Preact + Vite client with design system tokens ([#52](https://github.com/tomriquier2004-dev/chatisen/issues/52)) ([55e7f15](https://github.com/tomriquier2004-dev/chatisen/commit/55e7f154ae1c9d78abbcdc12c3bb982f46025845))

## 0.1.0 (2026-11-23)


### Fonctionnalités

* **infra:** add encrypted PostgreSQL backups with tested restore ([#31](https://github.com/tomriquier2004-dev/chatisen/issues/31)) ([ce6c8f9](https://github.com/tomriquier2004-dev/chatisen/commit/ce6c8f970ece2eb7ebcaa20fe599df019e637a4a))


### Documentation

* add shared agent rules (AGENTS.md, imported by CLAUDE.md) ([#18](https://github.com/tomriquier2004-dev/chatisen/issues/18)) ([7c8a5df](https://github.com/tomriquier2004-dev/chatisen/commit/7c8a5df8a9bc67e586b9d64590a60bf29e75cbb9))
* **agents:** merge Mathys's AGENTS.md proposal with the project rules ([#33](https://github.com/tomriquier2004-dev/chatisen/issues/33)) ([dabfcfd](https://github.com/tomriquier2004-dev/chatisen/commit/dabfcfd6c4ebb46285aedb38303582e50259ebf6))
* **architecture:** describe live room join/leave on membership change ([#30](https://github.com/tomriquier2004-dev/chatisen/issues/30)) ([6dc060a](https://github.com/tomriquier2004-dev/chatisen/commit/6dc060ac041b1261584e0ef778d5405e7b4b4f52))
* **planning:** replan project for the 11 December defence ([#21](https://github.com/tomriquier2004-dev/chatisen/issues/21)) ([87ad2f8](https://github.com/tomriquier2004-dev/chatisen/commit/87ad2f8572e749a9f51b4180518b08634605d30b))
* **prof-qa:** record answers from the meeting ([#19](https://github.com/tomriquier2004-dev/chatisen/issues/19)) ([8a4f730](https://github.com/tomriquier2004-dev/chatisen/commit/8a4f73080a5a4840e9df11de76755d890244ff46))
* **team:** assign Theo to messaging and Mathys to calls ([#14](https://github.com/tomriquier2004-dev/chatisen/issues/14)) ([2a24dc5](https://github.com/tomriquier2004-dev/chatisen/commit/2a24dc5395fe21ab3849630a6b3e0a660b3dffe2))

## Changelog

Ce fichier est tenu à jour par [release-please](https://github.com/googleapis/release-please) à partir des titres de PR mergées sur `main` (Conventional Commits). Ne pas l'éditer à la main : voir [ADR-0014](docs/adr/0014-release-please.md).
