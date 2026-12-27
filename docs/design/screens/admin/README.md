# Admin

Text extracted from design cells, including sample data and background layers. Check the linked image for visibility, position, state and icons.

## A1

[Overview](A1-overview.png) · [Flow 1](../../flows/README.md#flow-1) · [Flow 8](../../flows/README.md#flow-8)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Overview · Health of homelab. Strata reports this in one status call. · Quorum · Holds · atlas stands in for forge-2 · Leader · forge-1 · Holds the virtual IP · Nodes · 3 of 4 up · forge-2 down since 14:08 · Open alerts · 2 · forge-2 down · ssd-thin at 84% · Capacity · Resources promised to workloads · vCPU allocated · 37 of 93 · sum of node limits · RAM allocated · 61 of 208 GiB · never overcommitted · Disk promised · 7.8 of 20 TiB · 4 pools · Pseudo public IPs · 14 of 150 in 2 pools · Storage pools · All pools · Pool · Node · Used · ssd-thin · forge-2 · 84% · Warning · nvme-thin · 62% · hdd-thin · hestia · 41% · atlas · 10% · Manage nodes · Role · Status · CPU usage · RAM usage · Control + compute · leader · Up · 55% · 36% · 15 / 35.25 · 25 / 64 GiB · Control + compute · Down · No data · 12 / 23.25 · 18 / 48 GiB · 30% · 48% · 7 / 11.25 · 12 / 32 GiB · Compute · stand-in voter · 12% · 8% · 3 / 23.25 · 6 / 64 GiB

## A2

[Cluster menu](A2-cluster-menu.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Overview · Health of homelab. Strata reports this in one status call. · Quorum · Holds · atlas stands in for forge-2 · Leader · forge-1 · Holds the virtual IP · Nodes · 3 of 4 up · forge-2 down since 14:08 · Open alerts · 2 · forge-2 down · ssd-thin at 84% · Capacity · Resources promised to workloads · vCPU allocated · 37 of 93 · sum of node limits · RAM allocated · 61 of 208 GiB · never overcommitted · Disk promised · 7.8 of 20 TiB · 4 pools · Pseudo public IPs · 14 of 150 in 2 pools · Storage pools · All pools · Pool · Node · Used · ssd-thin · forge-2 · 84% · Warning · nvme-thin · 62% · hdd-thin · hestia · 41% · atlas · 10% · Manage nodes · Role · Status · CPU usage · RAM usage · Control + compute · leader · Up · 55% · 36% · 15 / 35.25 · 25 / 64 GiB · Control + compute · Down · No data · 12 / 23.25 · 18 / 48 GiB · 30% · 48% · 7 / 11.25 · 12 / 32 GiB · Compute · stand-in voter · 12% · 8% · 3 / 23.25 · 6 / 64 GiB · Cluster settings · Placement · Devices · Users · Sign-in · Projects · Images · Sizes · Recipes · Network settings · Backups · Audit log · Back to projects

## A3

[Nodes](A3-nodes.png) · [Flow 1](../../flows/README.md#flow-1) · [Flow 7](../../flows/README.md#flow-7)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · Add node · Allocation includes stopped workloads. Live usage is unavailable while a node is down. · (4) · Filter nodes · Role · Node · Status · Leader rank · Preferred · vCPU allocated · RAM usage · CPU usage · RAM allocated · Certificate · forge-1 · Control + compute · Up · Leader · 1 · Yes · 15 / 35.25 · 36% · 55% · 25 / 64 GiB · Renews 3 Feb · forge-2 · Down · 2 · 12 / 23.25 · — · 18 / 48 GiB · hestia · 3 · 7 / 11.25 · 48% · 30% · 12 / 32 GiB · Renews 9 Feb · atlas · Compute · stand-in voter · No · 3 / 23.25 · 8% · 12% · 6 / 64 GiB · Renews 1 Feb · Rows per page · 25 · 1–4 of 4 · After 5 minutes offline, an eligible stand-in can take the vote. It must reach every configured service VLAN.

## A4

[Add node](A4-add-node.png) · [Flow 7](../../flows/README.md#flow-7)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · Add node · Allocation includes stopped workloads. Live usage is unavailable while a node is down. · (4) · Filter nodes · Role · Node · Status · Leader rank · Preferred · vCPU allocated · RAM usage · CPU usage · RAM allocated · Certificate · forge-1 · Control + compute · Up · Leader · 1 · Yes · 15 / 35.25 · 36% · 55% · 25 / 64 GiB · Renews 3 Feb · forge-2 · Down · 2 · 12 / 23.25 · — · 18 / 48 GiB · hestia · 3 · 7 / 11.25 · 48% · 30% · 12 / 32 GiB · Renews 9 Feb · atlas · Compute · stand-in voter · No · 3 / 23.25 · 8% · 12% · 6 / 64 GiB · Renews 1 Feb · Rows per page · 25 · 1–4 of 4 · After 5 minutes offline, an eligible stand-in can take the vote. It must reach every configured service VLAN. · Join command ready · Run on boreas to join homelab (192.168.1.100). · Done · One-time command · Expires at 15:11 (UTC+7) · sudo stratad join \ · --token njt_4fQ9…k2Lx · Choose and confirm storage in the terminal before Strata initializes it.

## A5

[Node details](A5-node-details.png) · [Flow 7](../../flows/README.md#flow-7) · [Overview](#a5) · [Workloads](#a75) · [Storage](#a76) · [Activity](#a77)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · forge-1 · Up · Remove node · Control + compute · leader · rank 1 · preferred · Overview · Workloads · Storage · Activity · 1 hour · 6 hours · 12 hours · 1 day · 2 days · 7 days · 14 days · 30 days · Custom · 17 Dec 2026, 18:51 – 18 Dec 2026, 18:51 (UTC+7) · Auto-refresh: 1 min · vCPU allocated · 15 of 35.25 · (24 − 0.5) × 1.5 · cluster default · RAM allocated · 25 of 64 GiB · 37.5 GiB free · nvme-thin · 62% · 1.24 of 2 TiB · Load average · 3.21 / 2.84 / 2.16 · 1 / 5 / 15 minutes · 24 threads · CPU utilization · Mean · 24 threads · 100% · 75% · 50% · 25% · 0% · 18:00 · 00:00 · 06:00 · 12:00 · Memory used · Share of 64 GiB · Tasks · amber line at 24 threads · 32 · 24 · 16 · 8 · 0 · 1 min · 5 min · 15 min · Disk throughput · MiB/s · node total · 400 · 300 · 200 · 100 · Read · Write · Disk IOPS · Operations/s · node total · 8000 · 6000 · 4000 · 2000 · Network · Mbit/s · node total · 1000 · 750 · 500 · 250 · Received · Sent

## A75

[Node workloads](A75-node-workloads.png) · [Flow 7](../../flows/README.md#flow-7) · [Overview](#a5) · [Workloads](#a75) · [Storage](#a76) · [Activity](#a77)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · forge-1 · Up · Remove node · Control + compute · leader · rank 1 · preferred · Overview · Workloads · Storage · Activity · Workloads (9) · All projects on forge-1 · 15 vCPU allocated · 25 GiB RAM allocated · Stopped workloads retain their allocation. · Name · api-1 · build-1 · cache-1 · db-2 · dev-1 · docs-1 · gateway-1 · runner-2 · worker-1 · Project · web · course-sen201 · ml · Type · Orb · Status · Running · Stopped · vCPU · 2 · 1 · 4 · RAM · 4 GiB · 2 GiB · 6 GiB · 1 GiB

## A76

[Node storage](A76-node-storage.png) · [Flow 7](../../flows/README.md#flow-7) · [Overview](#a5) · [Workloads](#a75) · [Storage](#a76) · [Activity](#a77)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · forge-1 · Up · Remove node · Control + compute · leader · rank 1 · preferred · Overview · Workloads · Storage · Activity · Storage pools (1) · Physical use and logical promises are checked independently for each pool. · Pool · nvme-thin · Device · /dev/nvme1n1 · Used · 1.24 / 2 TiB · 62% · Promised · 2.6 / 4 TiB · Ratio · 2× inherited · Warn / block · 80% / 90% · Status · Healthy · Volumes (12) · Showing 1–6 of 12 · Includes detached volumes that still count against the pool limit. · Volume · api-1-root · archive · build-1-root · cache-1-root · db-2-data · db-2-root · Project · web · ml · course-sen201 · Workload · api-1 · — · build-1 · cache-1 · db-2 · Size · 40 GiB · 512 GiB · 80 GiB · 1024 GiB · 120 GiB · Attached · Detached · Next page →

## A77

[Node activity](A77-node-activity.png) · [Flow 7](../../flows/README.md#flow-7) · [Overview](#a5) · [Workloads](#a75) · [Storage](#a76) · [Activity](#a77)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · forge-1 · Up · Remove node · Control + compute · leader · rank 1 · preferred · Overview · Workloads · Storage · Activity · Node activity · Audit events for forge-1 · Last 7 days · Newest first · Time (UTC+7) · 18 Dec, 18:12 · 18 Dec, 14:08 · 17 Dec, 16:32 · 16 Dec, 09:17 · 15 Dec, 11:40 · 14 Dec, 08:10 · Actor · Admin · Strata · Event · CPU ratio changed · Leadership changed · Control preference changed · Certificate renewed · Leader rank changed · Node joined · Details · 1× → 1.5× (inherited) · forge-1 became leader · Preferred control node enabled · Next renewal on 3 Feb · 2 → 1 · Control + compute

## A6

[Node down](A6-node-down.png) · [Flow 7](../../flows/README.md#flow-7)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · forge-2 · Down for 3 min · Remove node · Control + compute · rank 2 · preferred · Overview · Workloads · Storage · Activity · forge-2 stopped answering at 14:08. Quorum holds with 2 of 3 control nodes. If forge-2 is still down at 14:13, Strata makes atlas a stand-in. · 1 hour · 6 hours · 12 hours · 1 day · 2 days · 7 days · 14 days · 30 days · Custom · 18 Dec 2026, 13:11 – 14:11 (UTC+7) · Auto-refresh: 1 min · vCPU allocated · 12 of 23.25 · (16 − 0.5) × 1.5 · cluster default · RAM allocated · 18 of 48 GiB · Allocation retained · nvme-thin · — · Usage unavailable · Load average · Live readings unavailable · CPU utilization · Mean · 16 threads · 100% · 75% · 50% · 25% · 0% · 13:11 · 13:26 · 13:41 · 13:56 · 14:11 · Memory used · Share of 48 GiB · Tasks · historical samples · 32 · 24 · 16 · 8 · 0 · 1 min · 5 min · 15 min · Disk throughput · MiB/s · node total · 400 · 300 · 200 · 100 · Read · Write · Disk IOPS · Operations/s · node total · 8000 · 6000 · 4000 · 2000 · Network · Mbit/s · node total · 1000 · 750 · 500 · 250 · Received · Sent

## A7

[Remove node](A7-remove-node.png) · [Flow 7](../../flows/README.md#flow-7)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · forge-2 · Down for 3 min · Remove node · Control + compute · rank 2 · preferred · Overview · Workloads · Storage · Activity · forge-2 stopped answering at 14:08. Quorum holds with 2 of 3 control nodes. If forge-2 is still down at 14:13, Strata makes atlas a stand-in. · 1 hour · 6 hours · 12 hours · 1 day · 2 days · 7 days · 14 days · 30 days · Custom · 18 Dec 2026, 13:11 – 14:11 (UTC+7) · Auto-refresh: 1 min · vCPU allocated · 12 of 23.25 · (16 − 0.5) × 1.5 · cluster default · RAM allocated · 18 of 48 GiB · Allocation retained · nvme-thin · — · Usage unavailable · Load average · Live readings unavailable · CPU utilization · Mean · 16 threads · 100% · 75% · 50% · 25% · 0% · 13:11 · 13:26 · 13:41 · 13:56 · 14:11 · Memory used · Share of 48 GiB · Tasks · historical samples · 32 · 24 · 16 · 8 · 0 · 1 min · 5 min · 15 min · Disk throughput · MiB/s · node total · 400 · 300 · 200 · 100 · Read · Write · Disk IOPS · Operations/s · node total · 8000 · 6000 · 4000 · 2000 · Network · Mbit/s · node total · 1000 · 750 · 500 · 250 · Received · Sent · Remove forge-2 from homelab? · Remove forge-2 · Cancel · Its certificate is revoked and it can’t rejoin without a new token. Its 7 Orbs and their disks are lost unless they have backups. · Type forge-2 to confirm · Enter the node name

## A8

[Storage pools](A8-storage-pools.png) · [Flow 7](../../flows/README.md#flow-7)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Storage pools · Edit defaults · Each disk must fit in one pool. The block threshold applies even when promised space remains. · Pools · (4) · Filter pools · Node · Pool · Used · Size · Promised · ratio · Warn at · Block at · Status · nvme-thin · forge-1 · 62% · 1.24 of 2 TiB · 2.6 of 4 TiB · 2× · 80% · 90% · Healthy · ssd-thin · forge-2 · 84% · 0.84 of 1 TiB · 1.9 of 2 TiB · 2× · Warning · hdd-thin · hestia · 41% · 1.64 of 4 TiB · 3.0 of 12 TiB · 3× · 70% · 85% · atlas · 10% · 0.1 of 1 TiB · 0.3 of 2 TiB · 2× · Rows per page · 25 · 1–4 of 4 · 1 · Bold values override cluster defaults. Existing workloads continue running when a pool reaches its limit.

## A9

[Cluster settings](A9-cluster-settings.png) · [Flow 7](../../flows/README.md#flow-7)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Cluster settings · Save changes · Manage control nodes, leader elections, networking and metric retention. · Control nodes · Number of control nodes · 3 · Only nodes that can serve every configured VIP are eligible to vote. · Preferred control nodes · forge-1 · forge-2 · hestia · Promote a stand-in after · 5 · min · If no eligible replacement is available, the voter set stays unchanged. · Leader rank · Lower numbers have higher priority. Only eligible nodes can lead. · Node · Rank · 1 · 2 · Service addresses · Set during activation. Nephos shares the Strata address by default. Both addresses follow the same leader. · Strata VIP · Node enrollment · 192.168.1.100 · Nephos VIP · Dashboard and API · 192.168.20.100/24 · VLAN 20 · Leader lease · The lease plus the clock drift margin must be less than the election timeout. · Lease duration · 4 · s · Election timeout · 6 · Clock drift margin · 0.5 · Lease plus drift: 4.5 s · The 6 s election timeout leaves 1.5 s of headroom. · Network · Underlay MTU in bytes · 1500 · Orbs use an MTU of 1450 bytes. · 9000 · Orbs use 1500 bytes. The network must support jumbo frames. · Monitoring history · Choose how long to keep each level of metric detail. · Full resolution · 7 · days · Hourly averages · 365

## A10

[Placement](A10-placement.png) · [Flow 1](../../flows/README.md#flow-1) · [Flow 4](../../flows/README.md#flow-4)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Placement · Save · Nephos picks the eligible node with the most free RAM unless you choose one. · Cluster defaults · CPU · 1.5 · × · Override CPU per node. · Disk · 2 · Override disk per pool. · RAM · 1× · never overcommitted · Node headroom · Reserved for the host on each node · Base RAM · 1 · GiB · RAM per running Orb · 50 · MiB · Grows with each running Orb. · Live growth · Orbs can grow live to · × boot · Larger resizes need a restart. · Existing Orbs keep their resources. New requests must fit the updated limits. · forge-1 right now · How these settings add up · Threads · 24 · vCPU limit · 35.25 = (24 − 0.5) × 1.5 · vCPU usage · 15 allocated · 20.25 free · 64 GiB · RAM reserve · 1.45 GiB (1 GiB + 9 × 50 MiB) · RAM allocated · 25 GiB · Free RAM · 37.5 GiB · Pick order · Most free RAM first · Host CPU reserve · 0.5 · vCPU · Set to 0 to use all threads for placement. · CPU weights · Higher weights give a group more CPU when groups compete. · Control plane · 300 · System services · 200 · All workloads · 100 · Use whole numbers from 1 to 10,000. Idle CPU stays available. · Weights do not guarantee a minimum share.

## A11

[Users](A11-users.png) · [Flow 1](../../flows/README.md#flow-1) · [Flow 2](../../flows/README.md#flow-2)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Users · Create local user · People who can sign in. The default limit is 5 projects each. · (5) · Filter by name or username · Origin · Name · Sign-in · Admin · Projects created · Last sign-in · Status · Tae · tae · Local · Yes · SSO · 4 of 5 · Today, 14:02 · Active · Edit · Disable · Reset password · Mai · mai@homelab · SSO required · No · 2 of 5 · Today, 13:40 · Pim · pim · 1 of 5 · Yesterday · Nok · nok@homelab · 0 · no limit · 3 Dec · Guest · guest · 0 of 5 · Never · Disabled · Enable · Rows per page · 25 · 1–5 of 5 · 1

## A12

[Edit user](A12-edit-user.png) · [Flow 2](../../flows/README.md#flow-2) · [Flow 3](../../flows/README.md#flow-3)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Users · Create local user · People who can sign in. The default limit is 5 projects each. · (5) · Filter by name or username · Origin · Name · Sign-in · Admin · Projects created · Last sign-in · Status · Tae · tae · Local · Yes · SSO · 4 of 5 · Today, 14:02 · Active · Edit · Disable · Reset password · Mai · mai@homelab · SSO required · No · 2 of 5 · Today, 13:40 · Pim · pim · 1 of 5 · Yesterday · Nok · nok@homelab · 0 · no limit · 3 Dec · Guest · guest · 0 of 5 · Never · Disabled · Enable · Rows per page · 25 · 1–5 of 5 · 1 · Edit Tae · Created 2 Oct 2026 · Save · Cancel · Project limit · 3 · Empty: use the default, 5. Tae has created 4. · Tae will be over the limit. Tae keeps all 4 projects but can’t create one until under 3. · Sign-in methods · Account · Disable account · Local password and Homelab SSO · Require SSO · Ends active sessions and blocks local sign-in, resets and unlinking.

## A13

[Sign-in](A13-sign-in.png) · [Flow 2](../../flows/README.md#flow-2)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Sign-in · Save · People can link SSO and a local password to the same account. · Local passwords · Keep at least one admin able to sign in with a password. · Users who must use SSO cannot sign in locally. · Single sign-on (OIDC) · Any OpenID Connect provider · Issuer URL · https://idm.homelab.lan/oauth2/openid/nephos · Client ID · nephos · Client secret · •••••••••••••••• · Stored encrypted. Leave as is to keep it. · Button label · Sign in with Homelab SSO · Before turning off SSO or changing the issuer · Everyone needs an allowed local password first. Review users who require SSO or have no password. Nephos keeps their project roles. · Preview · What users see · Username · Password · Sign in · or

## A14

[Projects](A14-projects.png) · [Flow 3](../../flows/README.md#flow-3)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Projects · Save defaults · Manage project creation and set initial quotas for new projects in homelab. · Creating projects · Anyone can create projects · Only admins · Default limit per user · 5 · Only projects created by this user count. Leave blank for no limit. · Default quotas · Leave blank for no cap. Enter 0 to allow none. · vCPU · 16 · RAM · 32 · GiB · Disk · Pseudo public IPs · (7) · Filter projects · Project · Created by · Members · Caps · ml · Tae · 4 · vCPU 32, RAM 64 GiB · Quotas · web · 2 · Defaults · lab · 1 · No caps · scratch · course-sen201 · Mai · vCPU 12 · thesis · shared-dns · Pim · 6 · Rows per page · 25 · 1–7 of 7

## A15

[Sizes](A15-sizes.png) · [Flow 4](../../flows/README.md#flow-4)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Sizes · Add size · Add series · Orbs use whole vCPUs. Fractional sizes are available only to Sparks and Cubes. · (5) · Filter sizes · Series: n1 · Clear filters · Size · vCPU · RAM · Orbs using it · Availability · n1.small · 1 · 1 GiB · 13 · Active · Edit · Delete · n1.medium · 2 · 4 GiB · 8 · n1.large · 4 · 8 GiB · custom · 0.001–256 · Custom · Whole vCPUs for Orbs · Rows per page · 25 · 1–5 of 5 · Editing a size leaves existing allocations unchanged. · n1.micro · 0.25 · 512 MiB · 0 · Spark and Cube only

## A16

[Images](A16-images.png) · [Flow 4](../../flows/README.md#flow-4) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Ready · 22.04 LTS · 598 MiB · — · 0 · Available · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Copying 62% · View progress · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed.

## A17

[Recipes](A17-recipes.png) · [Flow 4](../../flows/README.md#flow-4)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Recipes · Add recipe · Software users can add when they create an Orb. Nephos ships these six; one file per recipe lists the versions it installs. · (6) · Filter recipes · Recipe · Versions · Works on · Orbs using it · Docker · 27.3 · 26.1 · Ubuntu, Debian, Rocky, Fedora · 9 · Edit · Delete · Python · 3.13 · 3.12 · 3.11 · All images · 8 · Node.js via nvm · 22 · 20 · 4 · Rust · 1.90 · 2 · Go · 1.25 · 1.24 · 3 · CUDA · 13.0 · driver 580 · Ubuntu, Debian · NVIDIA GPU · Rows per page · 25 · 1–6 of 6 · 1 · docker.recipe · Edit the versions this recipe can install. · Save · Cancel · name: Docker · versions: · - "27.3" · - "26.1" · images: [ubuntu, debian, rocky, fedora] · install: \| · apt-get install -y docker-ce={{version}}* · Orbs keep the version they were created with.

## A18

[Devices](A18-devices.png) · [Flow 1](../../flows/README.md#flow-1)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Devices · PCI devices on each node. Mark one for passthrough, then assign it to a project. · (5) · Filter devices · Node · Device · Passthrough · Project · Used by · NVIDIA A100 80GB · 0000:41:00.0 · GPU · forge-1 · ml · train-3 · Edit assignment · NVIDIA RTX A4000 · 0000:81:00.0 · GPU · — · NVIDIA RTX 4090 · 0000:01:00.0 · GPU · forge-2 · Coral TPU · 0000:05:00.0 · USB · hestia · Intel X710 NIC · 0000:03:00.0 · Network · atlas · Rows per page · 25 · 1–5 of 5 · 1 · One Orb per device. An Orb with a device can’t move off its node.

## A19

[Network settings](A19-network-settings.png) · [Flow 1](../../flows/README.md#flow-1) · [Flow 4](../../flows/README.md#flow-4) · [Flow 6](../../flows/README.md#flow-6)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Network settings · Save · Ranges VPCs must avoid, and the pools that pseudo public IPs come from. · Reserved ranges · (4) · Add range · Range · Why · 10.10.40.0/24 · Home LAN, pool home-lan · Remove · 10.10.60.0/24 · Lab LAN, pool lab-net · 100.64.0.0/10 · Tailscale · 192.168.50.0/24 · Old lab LAN · 1 VPC is in conflict: lab-legacy in ml. New VPCs can’t use these ranges. Older ones keep running. · Pseudo public IP pools · (2) · Add pool · Name · Subnet · Nodes that can serve it · In use · home-lan · 10.10.40.100 – 10.10.40.199 · forge-1, forge-2, hestia, atlas · 14 of 100 · Default · lab-net · 10.10.60.10 – 10.10.60.59 · forge-1, hestia · 0 of 50 · A node can only answer for a pool on a network it is plugged into. New Orbs use the default pool unless they pick another. A pool with addresses in use can’t be deleted. · Edit pool

## A20

[Add IP pool](A20-add-ip-pool.png) · [Flow 6](../../flows/README.md#flow-6)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Network settings · Save · Ranges VPCs must avoid, and the pools that pseudo public IPs come from. · Reserved ranges · (3) · Add range · Range · Why · 10.10.40.0/24 · Home LAN, pool home-lan · Remove · 100.64.0.0/10 · Tailscale · 192.168.50.0/24 · Old lab LAN · 1 VPC is in conflict: lab-legacy in ml. New VPCs can’t use these ranges. Older ones keep running. · Pseudo public IP pools · (1) · Add pool · Name · Subnet · Nodes that can serve it · In use · home-lan · 10.10.40.100 – 10.10.40.199 · forge-1, forge-2, hestia, atlas · 14 of 100 · Default · A node can only answer for a pool on a network it is plugged into. New Orbs use the default pool unless they pick another. A pool with addresses in use can’t be deleted. · Add IP pool · Addresses on the LAN that Orbs can use as pseudo public IPs. · Cancel · lab-net · Lowercase letters, digits and dashes. · 10.10.60.0/24 · Any prefix length, such as /24 or /16. · First address · 10.10.60.10 · Last address · 10.10.60.59 · 50 addresses · Keep the range outside the router’s DHCP range. · Make this the default pool · Serving interfaces · Choose an interface from Strata on each node that reaches this LAN. · forge-1 · enp3s0.120 · VLAN 120 · forge-2 · Offline · hestia · enp2s0 · atlas · Not selected · Only selected nodes can host Orbs using this pool.

## A21

[Backups](A21-backups.png) · [Flow 7](../../flows/README.md#flow-7)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Backups · Manage backup destinations, protect cluster settings and review recent runs. · Backup destinations · Add destination · Name · Type · Source · Space used · Status · Home NAS · NFSv4 · nas.local:/nephos · 2 of 2 TiB · Full · Test connection · Edit · Remove · Recovery drive · USB · forge-1 / USB-02 · 216 of 512 GiB · Available · System backup · Run now · Encrypted cluster state and configuration. Orb disks are separate. · Destination · Schedule · Weekly on Sunday at 03:00 UTC · Next run · 27 Dec 2026, 03:00 UTC · Retention · Last 7 verified backups · Recovery key · Home lab · Public key · Edit schedule · Edit settings · Recent runs · All times in UTC · Backup · Started · Size · web-1 · Today, 13:51 · — · Failed · Nephos database · Today, 04:00 · 18 MiB · Done · db-1 · Today, 03:12 · 5.4 GiB · 20 Dec, 03:00 · 36 MiB · 4 recent runs · Copy database now · Bandwidth limit · Shared across all running backups. · 1 Gbit/s

## A22

[Audit log](A22-audit-log.png) · [Flow 1](../../flows/README.md#flow-1)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Audit log · Who created, changed or deleted what across the cluster, and when. · Events · Filter by resource or detail · Who · Project · Last 7 days · Clear filters · When (UTC+7) · Action · Resource · Details · Today, 14:13 · Strata · Changed · Node atlas · — · Promoted to stand-in control node · Today, 14:08 · Node forge-2 · Stopped answering, marked Down · Today, 11:02 · Tae · Orb train-3 · ml · Resized to n1.large, live · Today, 09:01 · Pool hdd-thin · Warn 80% → 70%, block 90% → 85% · Yesterday, 22:10 · Mai · Created · Orb ci-2 · course-sen201 · n1.medium on forge-2 · Yesterday, 18:02 · Sign-in · SSO client secret replaced · 16 Dec, 11:30 · Removed · Node boreas · Certificate revoked · Rows per page · 25 · 1–7 of 7 · 1

## A23

[First image](A23-first-image.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · — · 0 · Available · 22.04 LTS · 598 MiB · Debian · 13 · 402 MiB · Rocky Linux · 10 · 540 MiB · Alpine Linux · 3.22 · 58 MiB · Fedora Cloud · 43 · 470 MiB · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · No images downloaded yet. Enable a version or import your own image.

## A24

[Image details](A24-image-details.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Ready · 22.04 LTS · 598 MiB · — · 0 · Available · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Copying 62% · View progress · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed. · Ubuntu Server 24.04 LTS · Image details · Done · Architecture · x86-64 · Download size · Cloud-init · Supported · Default user · ubuntu · Release · Storage · Original · forge-1 · Orbs using it · Source and integrity · Source · Ubuntu Cloud Images · SHA-256 · Verified at download · End of support · See publisher lifecycle · View source · Copy SHA-256 · Original and cached copies · Cached copies are removed when no linked disks use them. The original stays on forge-1.

## A25

[Enable image](A25-enable-image.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · — · 0 · Available · 22.04 LTS · 598 MiB · Debian · 13 · 402 MiB · Rocky Linux · 10 · 540 MiB · Alpine Linux · 3.22 · 58 MiB · Fedora Cloud · 43 · 470 MiB · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · No images downloaded yet. Enable a version or import your own image. · Enable Debian 13 · Only this version will be downloaded. · Enable · Cancel · Source · Debian cloud images · Architecture · x86-64 · Download size · Cloud-init · Supported · Default user · debian · Image storage · Store the original on · Automatic · No NAS configured. forge-1 has the most free space. · Selected node · forge-1 · Free space · 318 GiB · Before the image becomes available · Strata verifies the size and SHA-256 checksum. Other nodes fetch a copy when an Orb needs it.

## A26

[Choose storage](A26-choose-storage.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · — · 0 · Available · 22.04 LTS · 598 MiB · Debian · 13 · 402 MiB · Rocky Linux · 10 · 540 MiB · Alpine Linux · 3.22 · 58 MiB · Fedora Cloud · 43 · 470 MiB · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · No images downloaded yet. Enable a version or import your own image. · Enable Debian 13 · Only this version will be downloaded. · Enable · Cancel · Source · Debian cloud images · Architecture · x86-64 · Download size · Cloud-init · Supported · Default user · debian · Image storage · Store the original on · hestia · Automatic · forge-1 · 318 GiB free · forge-1 · 318 GiB free · forge-2 · 206 GiB free · 124 GiB free · atlas · Offline · Before the image becomes available · Strata verifies the size and SHA-256 checksum. Other nodes fetch a copy when an Orb needs it.

## A27

[Download progress](A27-download-progress.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Ready · 22.04 LTS · 598 MiB · — · 0 · Available · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Copying 62% · View progress · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed. · Fedora Cloud 43 · Download in progress · Close · Destination · forge-1 · Source · 291 of 470 MiB · Operation steps · Reserve space · Done · Download image · Running · 3 · Verify SHA-256 · Waiting · Enable for new Orbs · You can close this panel · The download continues in the background. Follow it from Images or Operations. · View operation

## A28

[Download failed](A28-download-failed.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Ready · 22.04 LTS · 598 MiB · — · 0 · Available · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Failed · Retry · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed. · Fedora Cloud 43 · Download failed · Retry download · Cancel · Destination · forge-1 · Source · Verification failed · 470 of 470 MiB · Operation steps · Reserve space · Done · Download image · 3 · Verify SHA-256 · Enable for new Orbs · Skipped · Checksum mismatch · Strata discarded the file. Retry with the verified catalog entry or refresh the catalog first. · View operation

## A29

[Upload image](A29-upload-image.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Ready · 22.04 LTS · 598 MiB · — · 0 · Available · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Copying 62% · View progress · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed. · Add a custom cloud image to the cluster. · Upload · Cancel · Image file · lab.raw · 720 MiB · Choose file · Image name · lab-base-1 · Use a unique name for this image. · Family · lab-base · 1.0 · Default user (optional) · lab · Used in SSH connection instructions. · Image storage · Store the original on · Automatic · No NAS configured. forge-1 has 318 GiB free. · Custom image · After import, review the image and enable it for new Orbs. Only import files from a source you trust.

## A30

[Import from URL](A30-import-from-url.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Ready · 22.04 LTS · 598 MiB · — · 0 · Available · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Copying 62% · View progress · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed. · Import from URL · Add a custom cloud image to the cluster. · Import · Cancel · Source URL · https://images.example.org/lab.raw · Use a direct URL to the image file. · Image name · lab-base-1 · Use a unique name for this image. · Family · lab-base · 1.0 · Default user (optional) · lab · Used in SSH connection instructions. · Image storage · Store the original on · Automatic · No NAS configured. forge-1 has 318 GiB free. · Custom image · After import, review the image and enable it for new Orbs. Only import files from a source you trust.

## A31

[Disable image](A31-disable-image.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Ready · 22.04 LTS · 598 MiB · — · 0 · Available · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Copying 62% · View progress · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed. · Disable Ubuntu Server 24.04 LTS? · This version will disappear from the image picker. The 12 Orbs using it will keep running. · The original stays on forge-1. You can enable it again without downloading another copy. · Disable image · Cancel

## A32

[Image in use](A32-image-in-use.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Disabled · 22.04 LTS · 598 MiB · — · 0 · Available · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Ready · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Copying 62% · View progress · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed. · Cannot delete this image · Ubuntu Server 24.04 LTS · Close · Image in use · 12 Orbs still have disks linked to this image. Disabling the image does not remove those links. · Linked Orbs · forge-1 · 4 Orbs · forge-2 · 3 Orbs · atlas · 2 Orbs · Keep this version disabled to prevent new Orbs from using it. You can delete the original once no disks reference it.

## A33

[Delete image](A33-delete-image.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Ready · 22.04 LTS · 598 MiB · — · 0 · Disabled · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Copying 62% · View progress · AlmaLinux · 9 · Available · Rows per page · 25 · 1–7 of 7 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed. · Delete Ubuntu Server 22.04 LTS? · This removes the 598 MiB original from forge-1. No disks use this version. You can download it again from the catalog. · Type ubuntu-22.04 to confirm · Enter the image name · Delete image · Cancel

## A34

[Catalog offline](A34-catalog-offline.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · Catalog refresh failed. Showing the last verified catalog from 18 Dec at 08:00. Installed images are still available. · Retry refresh · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Ready · 22.04 LTS · 598 MiB · — · 0 · Available · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Copying 62% · View progress · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed.

## A35

[Image actions](A35-image-actions.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Ready · 22.04 LTS · 598 MiB · — · 0 · Available · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Copying 62% · View progress · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed. · Disable version · Delete image

## A36

[Import validation](A36-import-validation.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Ready · 22.04 LTS · 598 MiB · — · 0 · Available · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Copying 62% · View progress · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed. · Import from URL · Add a custom cloud image to the cluster. · Cancel · Source URL · https://images.example.org/lab.raw · Use a direct URL to the image file. · Image name · lab-base-1 · Use a unique name for this image. · Family · lab-base · 1.0 · Default user (optional) · lab · Used in SSH connection instructions. · Image storage · Store the original on · Automatic · No NAS configured. forge-1 has 318 GiB free. · Custom image · After import, review the image and enable it for new Orbs. Only import files from a source you trust. · images.example.org/lab.raw · Enter a full URL including the scheme. · ubuntu-24.04 · An image with this name already exists. · Import

## A37

[Custom image](A37-custom-image.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (8) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · forge-1, forge-2, hestia, atlas · 12 · Ready · 22.04 LTS · 598 MiB · — · 0 · Available · Debian · 13 · 402 MiB · forge-1, forge-2 · 4 · Rocky Linux · 10 · 540 MiB · hestia · 2 · Alpine Linux · 3.22 · 58 MiB · forge-2, hestia · Fedora Cloud · 43 · 470 MiB · Copying 62% · View progress · AlmaLinux · 9 · lab-base · 1.0 · 720 MiB · Disabled · Rows per page · 25 · 1–8 of 8 · 1 · The catalog refreshes daily. A node drops its cached copy when its last linked disk is removed.

## A38

[Shared storage](A38-shared-storage.png) · [Flow 11](../../flows/README.md#flow-11)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Images · Upload image · Import URL · Enable a version to download it for new Orbs. Disabling it leaves existing Orbs running. · (7) · Filter images · Status · Image · Version · Size · Cached on · Orbs · Enabled · Ubuntu Server · 24.04 LTS · 612 MiB · — · 0 · Available · 22.04 LTS · 598 MiB · Debian · 13 · 402 MiB · Rocky Linux · 10 · 540 MiB · Alpine Linux · 3.22 · 58 MiB · Fedora Cloud · 43 · 470 MiB · AlmaLinux · 9 · Rows per page · 25 · 1–7 of 7 · 1 · No images downloaded yet. Enable a version or import your own image. · Enable Debian 13 · Only this version will be downloaded. · Enable · Cancel · Source · Debian cloud images · Architecture · x86-64 · Download size · Cloud-init · Supported · Default user · debian · Image storage · Store the original on · Shared image library · Automatic placement uses the configured NAS. · Library path · /mnt/nas/images · Free space · 1.8 TiB · Nodes cache a local copy when an Orb needs this version. · Before the image becomes available · Strata verifies the size and SHA-256 checksum. Other nodes fetch a copy when an Orb needs it.

## A39

[Node actions](A39-node-actions.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · Add node · Allocation includes stopped workloads. Live usage is unavailable while a node is down. · (4) · Filter nodes · Role · Node · Status · Leader rank · Preferred · vCPU allocated · RAM usage · CPU usage · RAM allocated · Certificate · forge-1 · Control + compute · Up · Leader · 1 · Yes · 15 / 35.25 · 36% · 55% · 25 / 64 GiB · Renews 3 Feb · forge-2 · Down · 2 · 12 / 23.25 · — · 18 / 48 GiB · hestia · 3 · 7 / 11.25 · 48% · 30% · 12 / 32 GiB · Renews 9 Feb · atlas · Compute · stand-in voter · No · 3 / 23.25 · 8% · 12% · 6 / 64 GiB · Renews 1 Feb · Rows per page · 25 · 1–4 of 4 · After 5 minutes offline, an eligible stand-in can take the vote. It must reach every configured service VLAN. · Node settings · View storage pools · View certificate

## A40

[Node settings](A40-control-preferences.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · Add node · Allocation includes stopped workloads. Live usage is unavailable while a node is down. · (4) · Filter nodes · Role · Node · Status · Leader rank · Preferred · vCPU allocated · RAM usage · CPU usage · RAM allocated · Certificate · forge-1 · Control + compute · Up · Leader · 1 · Yes · 15 / 35.25 · 36% · 55% · 25 / 64 GiB · Renews 3 Feb · forge-2 · Down · 2 · 12 / 23.25 · — · 18 / 48 GiB · hestia · 3 · 7 / 11.25 · 48% · 30% · 12 / 32 GiB · Renews 9 Feb · atlas · Compute · stand-in voter · No · 3 / 23.25 · 8% · 12% · 6 / 64 GiB · Renews 1 Feb · Rows per page · 25 · 1–4 of 4 · After 5 minutes offline, an eligible stand-in can take the vote. It must reach every configured service VLAN. · Node settings · Administration / Control preferences and CPU · Save preferences · Close · Preferred control node · Lower ranks take priority. A preferred node must be online, caught up and able to serve every configured VIP. · CPU overcommit (×) · Minimum 1×. Clear to use the cluster default of 1.5×. · Current ratio: 1.5× (inherited). Existing workloads keep running. · Save CPU

## A41

[Node certificate](A41-node-certificate.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · Add node · Allocation includes stopped workloads. Live usage is unavailable while a node is down. · (4) · Filter nodes · Role · Node · Status · Leader rank · Preferred · vCPU allocated · RAM usage · CPU usage · RAM allocated · Certificate · forge-1 · Control + compute · Up · Leader · 1 · Yes · 15 / 35.25 · 36% · 55% · 25 / 64 GiB · Renews 3 Feb · forge-2 · Down · 2 · 12 / 23.25 · — · 18 / 48 GiB · hestia · 3 · 7 / 11.25 · 48% · 30% · 12 / 32 GiB · Renews 9 Feb · atlas · Compute · stand-in voter · No · 3 / 23.25 · 8% · 12% · 6 / 64 GiB · Renews 1 Feb · Rows per page · 25 · 1–4 of 4 · After 5 minutes offline, an eligible stand-in can take the vote. It must reach every configured service VLAN. · Node certificate · Cluster security · Close · Issuer · Strata cluster CA · Valid · Renewal · 3 Feb 2027 · Next step · Strata renews the certificate automatically. Removing the node revokes its certificate.

## A42

[Join token expired](A42-join-token-expired.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · Add node · Allocation includes stopped workloads. Live usage is unavailable while a node is down. · (4) · Filter nodes · Role · Node · Status · Leader rank · Preferred · vCPU allocated · RAM usage · CPU usage · RAM allocated · Certificate · forge-1 · Control + compute · Up · Leader · 1 · Yes · 15 / 35.25 · 36% · 55% · 25 / 64 GiB · Renews 3 Feb · forge-2 · Down · 2 · 12 / 23.25 · — · 18 / 48 GiB · hestia · 3 · 7 / 11.25 · 48% · 30% · 12 / 32 GiB · Renews 9 Feb · atlas · Compute · stand-in voter · No · 3 / 23.25 · 8% · 12% · 6 / 64 GiB · Renews 1 Feb · Rows per page · 25 · 1–4 of 4 · After 5 minutes offline, an eligible stand-in can take the vote. It must reach every configured service VLAN. · Join token expired · Close · New node · boreas · Device · /dev/nvme1n1 · Token · Expired · Fresh join token required · Create a fresh one-time join token. Existing members do not need to rejoin. · Back to Add node

## A43

[Removal progress](A43-removal-progress.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · forge-2 · Down for 3 min · Remove node · Control + compute · rank 2 · preferred · Overview · Workloads · Storage · Activity · forge-2 stopped answering at 14:08. Quorum holds with 2 of 3 control nodes. If forge-2 is still down at 14:13, Strata makes atlas a stand-in. · 1 hour · 6 hours · 12 hours · 1 day · 2 days · 7 days · 14 days · 30 days · Custom · 18 Dec 2026, 13:11 – 14:11 (UTC+7) · Auto-refresh: 1 min · vCPU allocated · 12 of 23.25 · (16 − 0.5) × 1.5 · cluster default · RAM allocated · 18 of 48 GiB · Allocation retained · nvme-thin · — · Usage unavailable · Load average · Live readings unavailable · CPU utilization · Mean · 16 threads · 100% · 75% · 50% · 25% · 0% · 13:11 · 13:26 · 13:41 · 13:56 · 14:11 · Memory used · Share of 48 GiB · Tasks · historical samples · 32 · 24 · 16 · 8 · 0 · 1 min · 5 min · 15 min · Disk throughput · MiB/s · node total · 400 · 300 · 200 · 100 · Read · Write · Disk IOPS · Operations/s · node total · 8000 · 6000 · 4000 · 2000 · Network · Mbit/s · node total · 1000 · 750 · 500 · 250 · Received · Sent · Removal progress · Operation summary · Close · Target · Remove forge-2 · Status · Running · Steps completed · 1 of 4 · Operation steps · 1 · Check quorum and membership · Done · 2 · Commit removal and revocation · 3 · Update control roles · Waiting · 4 · Refresh node inventory · You can close this panel · A removed node needs a new join token. Local disks are not migrated by this operation. · Operation ID · 0193e0a4-1003-74f3-8b5e-4c83230866c9 · View operation

## A44

[Removal blocked](A44-removal-blocked.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · forge-2 · Down for 3 min · Remove node · Control + compute · rank 2 · preferred · Overview · Workloads · Storage · Activity · forge-2 stopped answering at 14:08. Quorum holds with 2 of 3 control nodes. If forge-2 is still down at 14:13, Strata makes atlas a stand-in. · 1 hour · 6 hours · 12 hours · 1 day · 2 days · 7 days · 14 days · 30 days · Custom · 18 Dec 2026, 13:11 – 14:11 (UTC+7) · Auto-refresh: 1 min · vCPU allocated · 12 of 23.25 · (16 − 0.5) × 1.5 · cluster default · RAM allocated · 18 of 48 GiB · Allocation retained · nvme-thin · — · Usage unavailable · Load average · Live readings unavailable · CPU utilization · Mean · 16 threads · 100% · 75% · 50% · 25% · 0% · 13:11 · 13:26 · 13:41 · 13:56 · 14:11 · Memory used · Share of 48 GiB · Tasks · historical samples · 32 · 24 · 16 · 8 · 0 · 1 min · 5 min · 15 min · Disk throughput · MiB/s · node total · 400 · 300 · 200 · 100 · Read · Write · Disk IOPS · Operations/s · node total · 8000 · 6000 · 4000 · 2000 · Network · Mbit/s · node total · 1000 · 750 · 500 · 250 · Received · Sent · Removal blocked · Close · Node · Control status · Membership change in progress · Wait for the current membership change to commit, then check quorum before trying again. · Back to node details

## A45

[Pool actions](A45-pool-actions.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Storage pools · Edit defaults · Each disk must fit in one pool. The block threshold applies even when promised space remains. · Pools · (4) · Filter pools · Node · Pool · Used · Size · Promised · ratio · Warn at · Block at · Status · nvme-thin · forge-1 · 62% · 1.24 of 2 TiB · 2.6 of 4 TiB · 2× · 80% · 90% · Healthy · ssd-thin · forge-2 · 84% · 0.84 of 1 TiB · 1.9 of 2 TiB · 2× · Warning · hdd-thin · hestia · 41% · 1.64 of 4 TiB · 3.0 of 12 TiB · 3× · 70% · 85% · atlas · 10% · 0.1 of 1 TiB · 0.3 of 2 TiB · 2× · Rows per page · 25 · 1–4 of 4 · 1 · Bold values override cluster defaults. Existing workloads continue running when a pool reaches its limit. · Edit pool limits

## A46

[Pool limits](A46-pool-thresholds.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Storage pools · Edit defaults · Each disk must fit in one pool. The block threshold applies even when promised space remains. · Pools · (4) · Filter pools · Node · Pool · Used · Size · Promised · ratio · Warn at · Block at · Status · nvme-thin · forge-1 · 62% · 1.24 of 2 TiB · 2.6 of 4 TiB · 2× · 80% · 90% · Healthy · ssd-thin · forge-2 · 84% · 0.84 of 1 TiB · 1.9 of 2 TiB · 2× · Warning · hdd-thin · hestia · 41% · 1.64 of 4 TiB · 3.0 of 12 TiB · 3× · 70% · 85% · atlas · 10% · 0.1 of 1 TiB · 0.3 of 2 TiB · 2× · Rows per page · 25 · 1–4 of 4 · 1 · Bold values override cluster defaults. Existing workloads continue running when a pool reaches its limit. · Pool limits · Administration / Save limits · Save limits · Cancel · nvme-thin · forge-1 · Warn at (%) · 75 · Block new disks at (%) · 88 · Current use · The warning level must be lower than the block level. Existing workloads continue running. · Disk overcommit (×) · 1.5 · Minimum 1×. Clear to use the cluster default of 2×. · New limit: 3 TiB (2 TiB × 1.5). Already promised: 2.6 TiB. · Already promised · 2.6 of 3 TiB · 0.4 TiB left under the proposed limit

**Visual guidance** Compare promised space with the proposed logical limit independently of physical usage.

## A47

[Invalid pool limits](A47-invalid-pool-limits.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Storage pools · Edit defaults · Each disk must fit in one pool. The block threshold applies even when promised space remains. · Pools · (4) · Filter pools · Node · Pool · Used · Size · Promised · ratio · Warn at · Block at · Status · nvme-thin · forge-1 · 62% · 1.24 of 2 TiB · 2.6 of 4 TiB · 2× · 80% · 90% · Healthy · ssd-thin · forge-2 · 84% · 0.84 of 1 TiB · 1.9 of 2 TiB · 2× · Warning · hdd-thin · hestia · 41% · 1.64 of 4 TiB · 3.0 of 12 TiB · 3× · 70% · 85% · atlas · 10% · 0.1 of 1 TiB · 0.3 of 2 TiB · 2× · Rows per page · 25 · 1–4 of 4 · 1 · Bold values override cluster defaults. Existing workloads continue running when a pool reaches its limit. · Invalid pool limits · Storage thresholds · Close · Block · Current limits · 80% and 90% · Limits are out of order · Warning must be below block. Disk overcommit must be at least 1×. Existing limits still apply. · The block would occur before the warning · Block new disks · Warn · Edit pool limits

**Visual guidance** Compare draft thresholds on one percentage scale. Preserve the last saved values.

## A48

[Unsafe lease timing](A48-unsafe-lease-timing.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Cluster settings · Save changes · Manage control nodes, leader elections, networking and metric retention. · Control nodes · Number of control nodes · 3 · Only nodes that can serve every configured VIP are eligible to vote. · Preferred control nodes · forge-1 · forge-2 · hestia · Promote a stand-in after · 5 · min · If no eligible replacement is available, the voter set stays unchanged. · Leader rank · Lower numbers have higher priority. Only eligible nodes can lead. · Node · Rank · 1 · 2 · Service addresses · Set during activation. Nephos shares the Strata address by default. Both addresses follow the same leader. · Strata VIP · Node enrollment · 192.168.1.100 · Nephos VIP · Dashboard and API · 192.168.20.100/24 · VLAN 20 · Leader lease · The lease plus the clock drift margin must be less than the election timeout. · Lease duration · 5.6 · s · Election timeout · 6 · Clock drift margin · 0.5 · Lease plus drift is 6.1 s, above the 6 s timeout. · Reduce the lease to less than 5.5 s or increase the timeout above 6.1 s. · Network · Underlay MTU in bytes · 1500 · Orbs use an MTU of 1450 bytes. · 9000 · Orbs use 1500 bytes. The network must support jumbo frames. · Monitoring history · Choose how long to keep each level of metric detail. · Full resolution · 7 · days · Hourly averages · 365 · Unsafe lease timing · Cluster settings / Leader lease · Edit timing · Lease · 5.6 s · Drift margin · 0.5 s · 6 s · Changes were not saved · The lease plus drift is 6.1 s, above the 6 s timeout. Reduce the lease below 5.5 s or raise the timeout above 6.1 s. Your draft is still available. · Lease and drift exceed the timeout by 0.1 s · Lease + drift · 6.1 s

**Visual guidance** Place lease and drift on one scale against the election timeout. Equality is invalid.

## A49

[User actions](A49-local-user-actions.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Users · Create local user · People who can sign in. The default limit is 5 projects each. · (5) · Filter by name or username · Origin · Name · Sign-in · Admin · Projects created · Last sign-in · Status · Tae · tae · Local · Yes · SSO · 4 of 5 · Today, 14:02 · Active · Edit · Disable · Reset password · Mai · mai@homelab · SSO required · No · 2 of 5 · Today, 13:40 · Pim · pim · 1 of 5 · Yesterday · Nok · nok@homelab · 0 · no limit · 3 Dec · Guest · guest · 0 of 5 · Never · Disabled · Enable · Rows per page · 25 · 1–5 of 5 · 1 · Delete user

## A50

[Create local user](A50-create-local-user.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Users · Create local user · People who can sign in. The default limit is 5 projects each. · (5) · Filter by name or username · Origin · Name · Sign-in · Admin · Projects created · Last sign-in · Status · Tae · tae · Local · Yes · SSO · 4 of 5 · Today, 14:02 · Active · Edit · Disable · Reset password · Mai · mai@homelab · SSO required · No · 2 of 5 · Today, 13:40 · Pim · pim · 1 of 5 · Yesterday · Nok · nok@homelab · 0 · no limit · 3 Dec · Guest · guest · 0 of 5 · Never · Disabled · Enable · Rows per page · 25 · 1–5 of 5 · 1 · Administration / Create user · Create user · Cancel · Username · lin · Display name · Lin · Password · •••••••••••••• · Administrator · Project limit · 5 · Lin can link SSO later in Profile. Add Lin to a project to grant access. · Use at least 12 characters.

## A51

[Reset local password](A51-reset-local-password.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Users · Create local user · People who can sign in. The default limit is 5 projects each. · (5) · Filter by name or username · Origin · Name · Sign-in · Admin · Projects created · Last sign-in · Status · Tae · tae · Local · Yes · SSO · 4 of 5 · Today, 14:02 · Active · Edit · Disable · Reset password · Mai · mai@homelab · SSO required · No · 2 of 5 · Today, 13:40 · Pim · pim · 1 of 5 · Yesterday · Nok · nok@homelab · 0 · no limit · 3 Dec · Guest · guest · 0 of 5 · Never · Disabled · Enable · Rows per page · 25 · 1–5 of 5 · 1 · Reset local password · Administration / Set password · Set password · Cancel · Account · tae · Local password and Homelab SSO · New password · •••••••••••••• · Confirm password · Use at least 12 characters. Resetting the password ends other sessions. Homelab SSO stays connected.

## A52

[Disable account](A52-disable-account.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Users · Create local user · People who can sign in. The default limit is 5 projects each. · (5) · Filter by name or username · Origin · Name · Sign-in · Admin · Projects created · Last sign-in · Status · Tae · tae · Local · Yes · SSO · 4 of 5 · Today, 14:02 · Active · Edit · Disable · Reset password · Mai · mai@homelab · SSO required · No · 2 of 5 · Today, 13:40 · Pim · pim · 1 of 5 · Yesterday · Nok · nok@homelab · 0 · no limit · 3 Dec · Guest · guest · 0 of 5 · Never · Disabled · Enable · Rows per page · 25 · 1–5 of 5 · 1 · Disable Tae’s account? · Cancel · Tae will lose access through both password and SSO. Sessions will end. Projects and resources stay in place.

## A53

[Delete account](A53-delete-local-account.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Users · Create local user · People who can sign in. The default limit is 5 projects each. · (5) · Filter by name or username · Origin · Name · Sign-in · Admin · Projects created · Last sign-in · Status · Tae · tae · Local · Yes · SSO · 4 of 5 · Today, 14:02 · Active · Edit · Disable · Reset password · Mai · mai@homelab · SSO required · No · 2 of 5 · Today, 13:40 · Pim · pim · 1 of 5 · Yesterday · Nok · nok@homelab · 0 · no limit · 3 Dec · Guest · guest · 0 of 5 · Never · Disabled · Enable · Rows per page · 25 · 1–5 of 5 · 1 · Delete the disabled account guest? · Delete user · Cancel · Guest has no projects. Deleting this account removes its password and SSO link. The provider account stays intact.

## A54

[SSO configuration error](A54-sso-configuration-error.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Sign-in · Save · People can link SSO and a local password to the same account. · Local passwords · Keep at least one admin able to sign in with a password. · Users who must use SSO cannot sign in locally. · Single sign-on (OIDC) · Any OpenID Connect provider · Issuer URL · https://idm.homelab.lan/oauth2/openid/nephos · Client ID · nephos · Client secret · •••••••••••••••• · Stored encrypted. Leave as is to keep it. · Button label · Sign in with Homelab SSO · Before turning off SSO or changing the issuer · Everyone needs an allowed local password first. Review users who require SSO or have no password. Nephos keeps their project roles. · Preview · What users see · Username · Password · Sign in · or · SSO configuration error · Single sign-on · Close · Provider · Homelab SSO · Issuer · Missing · Required settings missing · Enter the HTTPS issuer URL and client credentials. Your current settings stay in effect until you save. · Edit SSO settings

## A55

[Default quotas](A55-default-quotas.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Projects · Save defaults · Manage project creation and set initial quotas for new projects in homelab. · Creating projects · Anyone can create projects · Only admins · Default limit per user · 5 · Only projects created by this user count. Leave blank for no limit. · Default quotas · Leave blank for no cap. Enter 0 to allow none. · vCPU · 16 · RAM · 32 · GiB · Disk · Pseudo public IPs · (7) · Filter projects · Project · Created by · Members · Caps · ml · Tae · 4 · vCPU 32, RAM 64 GiB · Quotas · web · 2 · Defaults · lab · 1 · No caps · scratch · course-sen201 · Mai · vCPU 12 · thesis · shared-dns · Pim · 6 · Rows per page · 25 · 1–7 of 7 · Administration / Save defaults · Cancel · vCPU · up to 3 decimal places · RAM (GiB) · Disk (GiB) · 500 · These quotas apply to new projects only. Leave blank for no cap. Enter 0 to allow none.

## A56

[Size actions](A56-size-actions.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Sizes · Add size · Add series · Orbs use whole vCPUs. Fractional sizes are available only to Sparks and Cubes. · (5) · Filter sizes · Series: n1 · Clear filters · Size · vCPU · RAM · Orbs using it · Availability · n1.small · 1 · 1 GiB · 13 · Active · Edit · Delete · n1.medium · 2 · 4 GiB · 8 · n1.large · 4 · 8 GiB · custom · 0.001–256 · Custom · Whole vCPUs for Orbs · Rows per page · 25 · 1–5 of 5 · Editing a size leaves existing allocations unchanged. · n1.micro · 0.25 · 512 MiB · 0 · Spark and Cube only · Edit size

## A57

[Add size](A57-add-size.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Sizes · Add size · Add series · Orbs use whole vCPUs. Fractional sizes are available only to Sparks and Cubes. · (5) · Filter sizes · Series: n1 · Clear filters · Size · vCPU · RAM · Orbs using it · Availability · n1.small · 1 · 1 GiB · 13 · Active · Edit · Delete · n1.medium · 2 · 4 GiB · 8 · n1.large · 4 · 8 GiB · custom · 0.001–256 · Custom · Whole vCPUs for Orbs · Rows per page · 25 · 1–5 of 5 · Editing a size leaves existing allocations unchanged. · n1.micro · 0.25 · 512 MiB · 0 · Spark and Cube only · Administration / Add size · Cancel · Series · n1 · Name · eighth · vCPU · up to 3 decimal places · 0.125 · RAM (MiB) · 512 · Sparks and Cubes can use n1.eighth. Orbs require a whole number of vCPUs.

## A58

[Edit size](A58-edit-size.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Sizes · Add size · Add series · Orbs use whole vCPUs. Fractional sizes are available only to Sparks and Cubes. · (5) · Filter sizes · Series: n1 · Clear filters · Size · vCPU · RAM · Orbs using it · Availability · n1.small · 1 · 1 GiB · 13 · Active · Edit · Delete · n1.medium · 2 · 4 GiB · 8 · n1.large · 4 · 8 GiB · custom · 0.001–256 · Custom · Whole vCPUs for Orbs · Rows per page · 25 · 1–5 of 5 · Editing a size leaves existing allocations unchanged. · n1.micro · 0.25 · 512 MiB · 0 · Spark and Cube only · Edit size · Administration / Save size · Save size · Cancel · Name · vCPU · up to 3 decimal places · RAM (MiB) · 6144 · Existing Orbs keep their current allocation. This change affects future size selections.

## A59

[Remove size](A59-remove-size.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Sizes · Add size · Add series · Orbs use whole vCPUs. Fractional sizes are available only to Sparks and Cubes. · (5) · Filter sizes · Series: n1 · Clear filters · Size · vCPU · RAM · Orbs using it · Availability · n1.small · 1 · 1 GiB · 13 · Active · Edit · Delete · n1.medium · 2 · 4 GiB · 8 · n1.large · 4 · 8 GiB · custom · 0.001–256 · Custom · Whole vCPUs for Orbs · Rows per page · 25 · 1–5 of 5 · Editing a size leaves existing allocations unchanged. · n1.micro · 0.25 · 512 MiB · 0 · Spark and Cube only · Remove n1.large from the picker? · Delete size · Cancel · This size will disappear from the catalog. Existing allocations stay unchanged.

## A60

[Add recipe](A60-add-recipe.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Recipes · Add recipe · Software users can add when they create an Orb. Nephos ships these six; one file per recipe lists the versions it installs. · (6) · Filter recipes · Recipe · Versions · Works on · Orbs using it · Docker · 27.3 · 26.1 · Ubuntu, Debian, Rocky, Fedora · 9 · Edit · Delete · Python · 3.13 · 3.12 · 3.11 · All images · 8 · Node.js via nvm · 22 · 20 · 4 · Rust · 1.90 · 2 · Go · 1.25 · 1.24 · 3 · CUDA · 13.0 · driver 580 · Ubuntu, Debian · NVIDIA GPU · Rows per page · 25 · 1–6 of 6 · 1 · Administration / Add recipe · Cancel · Name · runtime · Display name · Runtime tools · Recipe file · runtime.recipe · Suggested PCI vendor · Review the installation script and supported images before publishing a version.

## A61

[Delete recipe](A61-delete-recipe.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Recipes · Add recipe · Software users can add when they create an Orb. Nephos ships these six; one file per recipe lists the versions it installs. · (6) · Filter recipes · Recipe · Versions · Works on · Orbs using it · Docker · 27.3 · 26.1 · Ubuntu, Debian, Rocky, Fedora · 9 · Edit · Delete · Python · 3.13 · 3.12 · 3.11 · All images · 8 · Node.js via nvm · 22 · 20 · 4 · Rust · 1.90 · 2 · Go · 1.25 · 1.24 · 3 · CUDA · 13.0 · driver 580 · Ubuntu, Debian · NVIDIA GPU · Rows per page · 25 · 1–6 of 6 · 1 · Remove the Python recipe? · Delete recipe · Cancel · It will no longer be offered when creating an Orb. This does not uninstall software inside existing guests.

## A62

[Device assignment](A62-device-assignment.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Devices · PCI devices on each node. Mark one for passthrough, then assign it to a project. · (5) · Filter devices · Node · Device · Passthrough · Project · Used by · NVIDIA A100 80GB · 0000:41:00.0 · GPU · forge-1 · ml · train-3 · Edit assignment · NVIDIA RTX A4000 · 0000:81:00.0 · GPU · — · NVIDIA RTX 4090 · 0000:01:00.0 · GPU · forge-2 · Coral TPU · 0000:05:00.0 · USB · hestia · Intel X710 NIC · 0000:03:00.0 · Network · atlas · Rows per page · 25 · 1–5 of 5 · 1 · One Orb per device. An Orb with a device can’t move off its node. · Device assignment · Administration / Save assignment · Save assignment · Cancel · Enabled · The selected project can attach the device to one Orb on forge-1.

## A63

[Device in use](A63-device-in-use.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Devices · PCI devices on each node. Mark one for passthrough, then assign it to a project. · (5) · Filter devices · Node · Device · Passthrough · Project · Used by · NVIDIA A100 80GB · 0000:41:00.0 · GPU · forge-1 · ml · train-3 · Edit assignment · NVIDIA RTX A4000 · 0000:81:00.0 · GPU · — · NVIDIA RTX 4090 · 0000:01:00.0 · GPU · forge-2 · Coral TPU · 0000:05:00.0 · USB · hestia · Intel X710 NIC · 0000:03:00.0 · Network · atlas · Rows per page · 25 · 1–5 of 5 · 1 · One Orb per device. An Orb with a device can’t move off its node. · Device in use · Hardware inventory · Close · Attached to · Device attached to train-3 · Detach the device from train-3 before removing its project assignment. · Back to devices

## A64

[Add reserved range](A64-add-reserved-range.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Network settings · Save · Ranges VPCs must avoid, and the pools that pseudo public IPs come from. · Reserved ranges · (4) · Add range · Range · Why · 10.10.40.0/24 · Home LAN, pool home-lan · Remove · 10.10.60.0/24 · Lab LAN, pool lab-net · 100.64.0.0/10 · Tailscale · 192.168.50.0/24 · Old lab LAN · 1 VPC is in conflict: lab-legacy in ml. New VPCs can’t use these ranges. Older ones keep running. · Pseudo public IP pools · (2) · Add pool · Name · Subnet · Nodes that can serve it · In use · home-lan · 10.10.40.100 – 10.10.40.199 · forge-1, forge-2, hestia, atlas · 14 of 100 · Default · lab-net · 10.10.60.10 – 10.10.60.59 · forge-1, hestia · 0 of 50 · A node can only answer for a pool on a network it is plugged into. New Orbs use the default pool unless they pick another. A pool with addresses in use can’t be deleted. · Add reserved range · Administration / Add range · Cancel · 192.168.60.0/24 · Label · Lab management LAN · New VPCs cannot use this range. Existing overlapping VPCs are marked as conflicts.

## A65

[Range conflict](A65-range-conflict.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Network settings · Save · Ranges VPCs must avoid, and the pools that pseudo public IPs come from. · Reserved ranges · (4) · Add range · Range · Why · 10.10.40.0/24 · Home LAN, pool home-lan · Remove · 10.10.60.0/24 · Lab LAN, pool lab-net · 100.64.0.0/10 · Tailscale · 192.168.50.0/24 · Old lab LAN · 1 VPC is in conflict: lab-legacy in ml. New VPCs can’t use these ranges. Older ones keep running. · Pseudo public IP pools · (2) · Add pool · Name · Subnet · Nodes that can serve it · In use · home-lan · 10.10.40.100 – 10.10.40.199 · forge-1, forge-2, hestia, atlas · 14 of 100 · Default · lab-net · 10.10.60.10 – 10.10.60.59 · forge-1, hestia · 0 of 50 · A node can only answer for a pool on a network it is plugged into. New Orbs use the default pool unless they pick another. A pool with addresses in use can’t be deleted. · Range conflict · Reserved networks · Close · Label · Affected VPC · lab-legacy · Project · ml · Next step · The VPC continues running. Review the reservation before adding another network in this range.

## A66

[Remove reservation](A66-remove-reservation.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Network settings · Save · Ranges VPCs must avoid, and the pools that pseudo public IPs come from. · Reserved ranges · (4) · Add range · Range · Why · 10.10.40.0/24 · Home LAN, pool home-lan · Remove · 10.10.60.0/24 · Lab LAN, pool lab-net · 100.64.0.0/10 · Tailscale · 192.168.50.0/24 · Old lab LAN · 1 VPC is in conflict: lab-legacy in ml. New VPCs can’t use these ranges. Older ones keep running. · Pseudo public IP pools · (2) · Add pool · Name · Subnet · Nodes that can serve it · In use · home-lan · 10.10.40.100 – 10.10.40.199 · forge-1, forge-2, hestia, atlas · 14 of 100 · Default · lab-net · 10.10.60.10 – 10.10.60.59 · forge-1, hestia · 0 of 50 · A node can only answer for a pool on a network it is plugged into. New Orbs use the default pool unless they pick another. A pool with addresses in use can’t be deleted. · Remove the Old lab LAN reservation? · Cancel · The range can be selected for new VPCs if no other reservation or IP pool blocks it.

## A67

[IP pool actions](A67-ip-pool-actions.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Network settings · Save · Ranges VPCs must avoid, and the pools that pseudo public IPs come from. · Reserved ranges · (4) · Add range · Range · Why · 10.10.40.0/24 · Home LAN, pool home-lan · Remove · 10.10.60.0/24 · Lab LAN, pool lab-net · 100.64.0.0/10 · Tailscale · 192.168.50.0/24 · Old lab LAN · 1 VPC is in conflict: lab-legacy in ml. New VPCs can’t use these ranges. Older ones keep running. · Pseudo public IP pools · (2) · Add pool · Name · Subnet · Nodes that can serve it · In use · home-lan · 10.10.40.100 – 10.10.40.199 · forge-1, forge-2, hestia, atlas · 14 of 100 · Default · lab-net · 10.10.60.10 – 10.10.60.59 · forge-1, hestia · 0 of 50 · A node can only answer for a pool on a network it is plugged into. New Orbs use the default pool unless they pick another. A pool with addresses in use can’t be deleted. · Edit pool

## A68

[Edit IP pool](A68-edit-ip-pool.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Network settings · Save · Ranges VPCs must avoid, and the pools that pseudo public IPs come from. · Reserved ranges · (4) · Add range · Range · Why · 10.10.40.0/24 · Home LAN, pool home-lan · Remove · 10.10.60.0/24 · Lab LAN, pool lab-net · 100.64.0.0/10 · Tailscale · 192.168.50.0/24 · Old lab LAN · 1 VPC is in conflict: lab-legacy in ml. New VPCs can’t use these ranges. Older ones keep running. · Pseudo public IP pools · (2) · Add pool · Name · Subnet · Nodes that can serve it · In use · home-lan · 10.10.40.100 – 10.10.40.199 · forge-1, forge-2, hestia, atlas · 14 of 100 · Default · lab-net · 10.10.60.10 – 10.10.60.59 · forge-1, hestia · 0 of 50 · A node can only answer for a pool on a network it is plugged into. New Orbs use the default pool unless they pick another. A pool with addresses in use can’t be deleted. · Edit IP pool · Administration / Save pool · Save pool · Cancel · First address · 10.10.40.100 · Last address · 10.10.40.199 · forge-1 · enp3s0 · hestia · enp2s0 · Default pool · Yes · Keep allocated addresses inside the range. A node must be able to reach this LAN to serve addresses.

## A69

[Pool in use](A69-pool-in-use.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Network settings · Save · Ranges VPCs must avoid, and the pools that pseudo public IPs come from. · Reserved ranges · (4) · Add range · Range · Why · 10.10.40.0/24 · Home LAN, pool home-lan · Remove · 10.10.60.0/24 · Lab LAN, pool lab-net · 100.64.0.0/10 · Tailscale · 192.168.50.0/24 · Old lab LAN · 1 VPC is in conflict: lab-legacy in ml. New VPCs can’t use these ranges. Older ones keep running. · Pseudo public IP pools · (2) · Add pool · Name · Subnet · Nodes that can serve it · In use · home-lan · 10.10.40.100 – 10.10.40.199 · forge-1, forge-2, hestia, atlas · 14 of 100 · Default · lab-net · 10.10.60.10 – 10.10.60.59 · forge-1, hestia · 0 of 50 · A node can only answer for a pool on a network it is plugged into. New Orbs use the default pool unless they pick another. A pool with addresses in use can’t be deleted. · Pool in use · Delete IP pool · Close · Pool · Address · 10.10.40.121 · Used by · dev-1 · Allocated addresses block deletion · Release all addresses in the pool and choose another default before deleting it. · Address allocation · Pool · home-lan · Assigned to · → · Back to IP pools

**Visual guidance** Trace the allocation from its pool to the Orb preventing deletion.

## A70

[Database copy](A70-database-copy.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Backups · Manage backup destinations, protect cluster settings and review recent runs. · Backup destinations · Add destination · Name · Type · Source · Space used · Status · Home NAS · NFSv4 · nas.local:/nephos · 2 of 2 TiB · Full · Test connection · Edit · Remove · Recovery drive · USB · forge-1 / USB-02 · 216 of 512 GiB · Available · System backup · Run now · Encrypted cluster state and configuration. Orb disks are separate. · Destination · Schedule · Weekly on Sunday at 03:00 UTC · Next run · 27 Dec 2026, 03:00 UTC · Retention · Last 7 verified backups · Recovery key · Home lab · Public key · Edit schedule · Edit settings · Recent runs · All times in UTC · Backup · Started · Size · web-1 · Today, 13:51 · — · Failed · Nephos database · Today, 04:00 · 18 MiB · Done · db-1 · Today, 03:12 · 5.4 GiB · 20 Dec, 03:00 · 36 MiB · 4 recent runs · Copy database now · Bandwidth limit · Shared across all running backups. · 1 Gbit/s · Database copy · Operation summary · Close · Target · Copy the Nephos database · Running · Steps completed · 1 of 4 · Operation steps · 1 · Check destination · 2 · Create a consistent database copy · 3 · Write the backup file · Waiting · 4 · Record the run · You can close this panel · This copy contains Nephos state. It does not include VM disks. · Operation ID · 0193e0a4-4fae-76ec-8b57-1e895523b0a4 · View operation

## A71

[Backup folder full](A71-backup-folder-full.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Backups · Manage backup destinations, protect cluster settings and review recent runs. · Backup destinations · Add destination · Name · Type · Source · Space used · Status · Home NAS · NFSv4 · nas.local:/nephos · 2 of 2 TiB · Full · Test connection · Edit · Remove · Recovery drive · USB · forge-1 / USB-02 · 216 of 512 GiB · Available · System backup · Run now · Encrypted cluster state and configuration. Orb disks are separate. · Destination · Schedule · Weekly on Sunday at 03:00 UTC · Next run · 27 Dec 2026, 03:00 UTC · Retention · Last 7 verified backups · Recovery key · Home lab · Public key · Edit schedule · Edit settings · Recent runs · All times in UTC · Backup · Started · Size · web-1 · Today, 13:51 · — · Failed · Nephos database · Today, 04:00 · 18 MiB · Done · db-1 · Today, 03:12 · 5.4 GiB · 20 Dec, 03:00 · 36 MiB · 4 recent runs · Copy database now · Bandwidth limit · Shared across all running backups. · 1 Gbit/s · Backup folder full · Backup history · Close · Run · web-1 · 13:51 · Project · ml · Retry the backup · Free space or choose another destination. Then retry the backup. · 0 TiB free · 2 of 2 TiB used · Manage destinations

**Visual guidance** Show the full destination using measured capacity and remaining space. A failed run alone cannot establish a usage percentage.

## A72

[Cluster audit event](A72-cluster-audit-event.png)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Audit log · Who created, changed or deleted what across the cluster, and when. · Events · Filter by resource or detail · Who · Project · Last 7 days · Clear filters · When (UTC+7) · Action · Resource · Details · Today, 14:13 · Strata · Changed · Node atlas · — · Promoted to stand-in control node · Today, 14:08 · Node forge-2 · Stopped answering, marked Down · Today, 11:02 · Tae · Orb train-3 · ml · Resized to n1.large, live · Today, 09:01 · Pool hdd-thin · Warn 80% → 70%, block 90% → 85% · Yesterday, 22:10 · Mai · Created · Orb ci-2 · course-sen201 · n1.medium on forge-2 · Yesterday, 18:02 · Sign-in · SSO client secret replaced · 16 Dec, 11:30 · Removed · Node boreas · Certificate revoked · Rows per page · 25 · 1–7 of 7 · 1 · Cluster audit event · Storage settings · Close · Updated storage thresholds · hdd-thin · hestia · Actor · Warning · 70% · Block · 85% · Next step · Compare the new thresholds with the current pool use in Storage pools.

## A73

[Choose serving interface](A73-choose-serving-interface.png) · [Flow 6](../../flows/README.md#flow-6)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Network settings · Save · Ranges VPCs must avoid, and the pools that pseudo public IPs come from. · Reserved ranges · (4) · Add range · Range · Why · 10.10.40.0/24 · Home LAN, pool home-lan · Remove · 10.10.60.0/24 · Lab LAN, pool lab-net · 100.64.0.0/10 · Tailscale · 192.168.50.0/24 · Old lab LAN · 1 VPC is in conflict: lab-legacy in ml. New VPCs can’t use these ranges. Older ones keep running. · Pseudo public IP pools · (2) · Add pool · Name · Subnet · Nodes that can serve it · In use · home-lan · 10.10.40.100 – 10.10.40.199 · forge-1, forge-2, hestia, atlas · 14 of 100 · Default · lab-net · 10.10.60.10 – 10.10.60.59 · forge-1, hestia · 0 of 50 · A node can only answer for a pool on a network it is plugged into. New Orbs use the default pool unless they pick another. A pool with addresses in use can’t be deleted. · Choose serving interface · Administration / Apply selection · Apply selection · Cancel · Node · forge-1 · Interface · enp3s0.120 · VLAN 120 · Link · Up · Inventory · Strata · Confirm the interface reaches the pool LAN. Only reported VLAN tags appear.

## A74

[Interface unavailable](A74-interface-unavailable.png) · [Flow 6](../../flows/README.md#flow-6)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Network settings · Save · Ranges VPCs must avoid, and the pools that pseudo public IPs come from. · Reserved ranges · (4) · Add range · Range · Why · 10.10.40.0/24 · Home LAN, pool home-lan · Remove · 10.10.60.0/24 · Lab LAN, pool lab-net · 100.64.0.0/10 · Tailscale · 192.168.50.0/24 · Old lab LAN · 1 VPC is in conflict: lab-legacy in ml. New VPCs can’t use these ranges. Older ones keep running. · Pseudo public IP pools · (2) · Add pool · Name · Subnet · Nodes that can serve it · In use · home-lan · 10.10.40.100 – 10.10.40.199 · forge-1, forge-2, hestia, atlas · 14 of 100 · Default · lab-net · 10.10.60.10 – 10.10.60.59 · forge-1, hestia · 0 of 50 · A node can only answer for a pool on a network it is plugged into. New Orbs use the default pool unless they pick another. A pool with addresses in use can’t be deleted. · Interface unavailable · Close · Pool · Node · forge-1 · Interface · enp3s0.120 · Status · Missing from Strata inventory · Interface missing from inventory · Return to the interface picker, refresh the list and select an interface from forge-1. · Choose another interface

## A78

[Add destination](A78-add-destination.png) · [Flow 7](../../flows/README.md#flow-7)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Backups · Manage backup destinations, protect cluster settings and review recent runs. · Backup destinations · Add destination · Name · Type · Source · Space used · Status · Home NAS · NFSv4 · nas.local:/nephos · 2 of 2 TiB · Full · Test connection · Edit · Remove · Recovery drive · USB · forge-1 / USB-02 · 216 of 512 GiB · Available · System backup · Run now · Encrypted cluster state and configuration. Orb disks are separate. · Destination · Schedule · Weekly on Sunday at 03:00 UTC · Next run · 27 Dec 2026, 03:00 UTC · Retention · Last 7 verified backups · Recovery key · Home lab · Public key · Edit schedule · Edit settings · Recent runs · All times in UTC · Backup · Started · Size · web-1 · Today, 13:51 · — · Failed · Nephos database · Today, 04:00 · 18 MiB · Done · db-1 · Today, 03:12 · 5.4 GiB · 20 Dec, 03:00 · 36 MiB · 4 recent runs · Copy database now · Bandwidth limit · Shared across all running backups. · 1 Gbit/s · Connect storage for system or Orb backups. · Offsite NAS · Server · nas-backup.local · Export path · /volume1/nephos · This storage is independent of the cluster. · Required for system backups. · Connected · 3 control nodes verified · 1.8 TiB available · Cancel

## A79

[Edit backup schedule](A79-edit-backup-schedule.png) · [Flow 7](../../flows/README.md#flow-7)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Backups · Manage backup destinations, protect cluster settings and review recent runs. · Backup destinations · Add destination · Name · Type · Source · Space used · Status · Home NAS · NFSv4 · nas.local:/nephos · 2 of 2 TiB · Full · Test connection · Edit · Remove · Recovery drive · USB · forge-1 / USB-02 · 216 of 512 GiB · Available · System backup · Run now · Encrypted cluster state and configuration. Orb disks are separate. · Destination · Schedule · Weekly on Sunday at 03:00 UTC · Next run · 27 Dec 2026, 03:00 UTC · Retention · Last 7 verified backups · Recovery key · Home lab · Public key · Edit schedule · Edit settings · Recent runs · All times in UTC · Backup · Started · Size · web-1 · Today, 13:51 · — · Failed · Nephos database · Today, 04:00 · 18 MiB · Done · db-1 · Today, 03:12 · 5.4 GiB · 20 Dec, 03:00 · 36 MiB · 4 recent runs · Copy database now · Bandwidth limit · Shared across all running backups. · 1 Gbit/s · System backup · Recovery drive · Frequency · Daily · Weekly · Monthly · Custom · Day of week · Sunday · Time (UTC) · 03:00 · Suggested schedules · Daily at 02:00 · Weekly on Sunday at 03:00 · Monthly on the 1st at 04:00 · All times are in UTC. Choose Custom to enter a cron expression. · Next backup · Sunday, 27 December 2026 at 03:00 UTC · Turn off schedule · Cancel · Save schedule

## A80

[Select node disks](A80-select-node-disks.png) · [Flow 7](../../flows/README.md#flow-7)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · Add node · Allocation includes stopped workloads. Live usage is unavailable while a node is down. · (4) · Filter nodes · Role · Node · Status · Leader rank · Preferred · vCPU allocated · RAM usage · CPU usage · RAM allocated · Certificate · forge-1 · Control + compute · Up · Leader · 1 · Yes · 15 / 35.25 · 36% · 55% · 25 / 64 GiB · Renews 3 Feb · forge-2 · Down · 2 · 12 / 23.25 · — · 18 / 48 GiB · hestia · 3 · 7 / 11.25 · 48% · 30% · 12 / 32 GiB · Renews 9 Feb · atlas · Compute · stand-in voter · No · 3 / 23.25 · 8% · 12% · 6 / 64 GiB · Renews 1 Feb · Rows per page · 25 · 1–4 of 4 · After 5 minutes offline, an eligible stand-in can take the vote. It must reach every configured service VLAN. · Generate a one-time command to run on the new compute node. · Cancel · Generate join command · Name · boreas · Detect on the new node · Add disk or partition · Choose and confirm in the terminal, or specify disks here for automation. · › Import device inventory for automation

## A81

[Add disk or partition](A81-add-disk-or-partition.png) · [Flow 7](../../flows/README.md#flow-7)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · Add node · Allocation includes stopped workloads. Live usage is unavailable while a node is down. · (4) · Filter nodes · Role · Node · Status · Leader rank · Preferred · vCPU allocated · RAM usage · CPU usage · RAM allocated · Certificate · forge-1 · Control + compute · Up · Leader · 1 · Yes · 15 / 35.25 · 36% · 55% · 25 / 64 GiB · Renews 3 Feb · forge-2 · Down · 2 · 12 / 23.25 · — · 18 / 48 GiB · hestia · 3 · 7 / 11.25 · 48% · 30% · 12 / 32 GiB · Renews 9 Feb · atlas · Compute · stand-in voter · No · 3 / 23.25 · 8% · 12% · 6 / 64 GiB · Renews 1 Feb · Rows per page · 25 · 1–4 of 4 · After 5 minutes offline, an eligible stand-in can take the vote. It must reach every configured service VLAN. · Optional storage selection for unattended joins. · Cancel · Generate join command · Name · boreas · Choose disks and partitions · Example inventory · 2 disks · Samsung 980 · 512 GiB · Partitioned · Partition 1 · 1 GiB · Boot · Partition 2 · 111 GiB · Mounted · Partition 3 · 400 GiB · WD Blue · 256 GiB · Done (0 selected)

## A82

[Selected devices](A82-duplicate-device.png) · [Flow 7](../../flows/README.md#flow-7)

Services · Administration · Search resources, services and docs · / · 1 node down · TK · Cluster · Nodes · Add node · Allocation includes stopped workloads. Live usage is unavailable while a node is down. · (4) · Filter nodes · Role · Node · Status · Leader rank · Preferred · vCPU allocated · RAM usage · CPU usage · RAM allocated · Certificate · forge-1 · Control + compute · Up · Leader · 1 · Yes · 15 / 35.25 · 36% · 55% · 25 / 64 GiB · Renews 3 Feb · forge-2 · Down · 2 · 12 / 23.25 · — · 18 / 48 GiB · hestia · 3 · 7 / 11.25 · 48% · 30% · 12 / 32 GiB · Renews 9 Feb · atlas · Compute · stand-in voter · No · 3 / 23.25 · 8% · 12% · 6 / 64 GiB · Renews 1 Feb · Rows per page · 25 · 1–4 of 4 · After 5 minutes offline, an eligible stand-in can take the vote. It must reach every configured service VLAN. · Optional storage selection for unattended joins. · Cancel · Generate join command · Name · boreas · Choose disks and partitions · Example inventory · 2 disks · Samsung 980 · 512 GiB · Partitioned · Partition 1 · 1 GiB · Boot · Partition 2 · 111 GiB · Mounted · Partition 3 · 400 GiB · WD Blue · 256 GiB · Done (1 selected)
