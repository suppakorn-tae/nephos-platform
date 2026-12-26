# Network

Text extracted from design cells, including sample data and background layers. Check the linked image for visibility, position, state and icons.

## N1

[VPCs](N1-vpcs.png) · [Flow 1](../../flows/README.md#flow-1) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · Private networks are isolated. Different VPCs can use overlapping ranges. · (4) · Create VPC · Filter by name or range · Status · Name · Range · Subnets · Owner project · Shared with · default · 10.0.0.0/16 · 1 · — · Healthy · train-net · 10.20.0.0/16 · 2 · course-sen201 · lab-legacy · 192.168.50.0/24 · In conflict · dns-shared · 10.99.0.0/24 · shared-dns · Shared to ml · Rows per page · 25 · 1–4 of 4 · lab-legacy is in conflict. An admin reserved 192.168.50.0/24 for the home LAN after this VPC was made. It keeps running; new Orbs can’t join it. · Details

## N2

[Create VPC](N2-create-vpc.png) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · Private networks are isolated. Different VPCs can use overlapping ranges. · (4) · Create VPC · Filter by name or range · Status · Name · Range · Subnets · Owner project · Shared with · default · 10.0.0.0/16 · 1 · — · Healthy · train-net · 10.20.0.0/16 · 2 · course-sen201 · lab-legacy · 192.168.50.0/24 · In conflict · dns-shared · 10.99.0.0/24 · shared-dns · Shared to ml · Rows per page · 25 · 1–4 of 4 · Owned by ml. You can share it into other projects later. · Cancel · vpc-20260731-1950 · 10.30.0.0/16 · Free: no reserved range or visible VPC uses it. · Suggest another · First subnet range · 10.30.1.0/24 · NAT to the internet · Error state: a reserved range · 100.64.10.0/24 · Reserved for Tailscale (100.64.0.0/10). Pick another range. · First subnet name · subnet-20260731-1950

## N3

[VPC · subnets](N3-vpc-subnets.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · train-net · Healthy · More · Share · Owner project ml · 10.20.0.0/16 · Subnets · Sharing · Security groups · Virtual IPs · Activity · (2) · Add subnet · Name · Range · Addresses · Orbs · Gateway · NAT · train-a · 10.20.1.0/24 · 245 of 251 free · 2 · 10.20.1.1 · On · Rename · Delete · train-b · 10.20.2.0/24 · 249 of 251 free · 1 · 10.20.2.1 · Off

## N5

[VPC · sharing](N5-vpc-sharing.png) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · train-net · Healthy · More · Share · Owner project ml · 10.20.0.0/16 · Subnets · Sharing · Security groups · Virtual IPs · Activity · Shared with · (1) · The whole VPC is shared. ml keeps the range, the quota and the right to delete it. · Share with project · Project · Their Orbs here · Shared · course-sen201 · 3 · 1 Dec 2026 by Tae · Remove sharing · Share train-net · Cancel · lab · Projects where you’re an owner. · lab can place Orbs in every subnet of train-net. Only ml can add subnets, change rules or delete the VPC.

## N6

[Security groups](N6-security-groups.png) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Security groups · Firewall rules for Orbs. Inside a VPC everything is allowed by default; inbound from outside is blocked. · (4) · Create group · Filter groups · Name · Inbound rules · Outbound · Used by · From preset · default · 0 · All open · dev-1, train-3, db-1, web-1 · — · ssh · 1 · dev-1, train-3 · web · 3 · web-1, dev-1 · db-internal · db-1 · Rows per page · 25 · 1–4 of 4

## N7

[Security group · presets](N7-security-group-presets.png) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Security groups · web · More · In default · used by web-1, dev-1 · Inbound rules · Outbound rules · Orbs · (3) · Add rule · Add from preset · Protocol · Ports · Source · Description · TCP · 80 · 0.0.0.0/0 · From preset web · Remove rule · 443 · 8080 · 10.0.1.0/24 · Dev server, added by Tae · PRESETS · TCP 80, 443 from anywhere · ssh · TCP 22 from anywhere · Presets are copied, not linked. Editing these rules never changes the preset, and a changed preset never changes this group.

## N8

[Add rule](N8-add-rule.png) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Security groups · web · More · In default · used by web-1, dev-1 · Inbound rules · Outbound rules · Orbs · (3) · Add rule · Add from preset · Protocol · Ports · Source · Description · TCP · 80 · 0.0.0.0/0 · From preset web · Remove rule · 443 · 8080 · 10.0.1.0/24 · Dev server, added by Tae · Add inbound rule · Applies to every Orb in web at once. · Cancel · 5432 · One port, a range like 8000-8100, or All. · 10.20.0.0/16 · A range, or a security group to allow its Orbs. · optional · Postgres from train-net · Error state: overlapping rule · TCP 80 from 0.0.0.0/0 already exists in web.

## N9

[Pseudo public IPs · row actions](N9-pseudo-public-ips-row-menu.png) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Pseudo public IPs · LAN addresses that map 1:1 to an Orb. New Orbs get one by default. · Pseudo public IPs in ml · 3 of 5 · (3) · Assign to Orb · Filter addresses · Address · Pool · Orb · Private IP · Node · Since · 10.10.40.121 · home-lan · dev-1 · 10.0.1.21 · default · forge-1 · 2 Dec 2026 · Move · Copy · Release · 10.10.40.130 · train-3 · 10.0.1.30 · 28 Nov 2026 · 10.10.40.113 · web-1 · 10.0.1.13 · hestia · 18 Nov 2026 · Rows per page · 25 · 1–3 of 3 · 1 · Addresses come from the admin’s pools on the LAN. New Orbs use the default pool, home-lan, unless they pick another. · Move to another Orb

## N10

[Virtual IPs](N10-virtual-ips.png) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · train-net · Healthy · More · Share · Owner project ml · 10.20.0.0/16 · Subnets · Sharing · Security groups · Virtual IPs · Activity · (2) · Create virtual IP · Address · Subnet · Allowed Orbs · Held by · Status · 10.20.1.250 · train-a · lb-1, lb-2 · lb-1 · Held · Edit · Delete · 10.20.1.249 · nobody · Unheld · An extra address that keepalived or a similar tool moves between Orbs. · Create · Cancel · train-a · 10.20.1.0/24 · 10.20.1.251 · A free address in the subnet. · Orbs allowed to hold it · lb-2 · Moves work while Nephos is down. Nephos only records the holder. A move takes about 1 s.

## N11

[DNS records](N11-dns-records.png) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · DNS · Records · Names that resolve inside a VPC. Every Orb gets an A and a PTR record automatically. · VPC · train-net · (5) · Add record · Filter records · Type · Source · Name · Value · TTL · lb-1.train-net · A · 10.20.1.11 · 60 · Automatic · Copy · 11.1.20.10.in-addr.arpa · PTR · api.train-net · CNAME · 300 · Tae · Edit · Delete · _grpc._tcp.train-net · SRV · 10 5 50051 lb-1.train-net · Mai · TXT · "owner=ml" · Rows per page · 25 · 1–5 of 5 · 1

## N12

[Add DNS record](N12-add-dns-record.png) · [Flow 1](../../flows/README.md#flow-1) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · DNS · Records · Names that resolve inside a VPC. Every Orb gets an A and a PTR record automatically. · VPC · train-net · (5) · Add record · Filter records · Type · Source · Name · Value · TTL · lb-1.train-net · A · 10.20.1.11 · 60 · Automatic · Copy · 11.1.20.10.in-addr.arpa · PTR · api.train-net · CNAME · 300 · Tae · Edit · Delete · _grpc._tcp.train-net · SRV · 10 5 50051 lb-1.train-net · Mai · TXT · "owner=ml" · Rows per page · 25 · 1–5 of 5 · 1 · Add DNS record · In train-net. Supported: A, AAAA, CNAME, TXT, SRV. · Cancel · mail · .train-net · MX · MX and NS aren’t supported. · 10.20.1.30 · s

## N13

[VPC actions](N13-vpc-actions.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · Private networks are isolated. Different VPCs can use overlapping ranges. · (4) · Create VPC · Filter by name or range · Status · Name · Range · Subnets · Owner project · Shared with · default · 10.0.0.0/16 · 1 · — · Healthy · train-net · 10.20.0.0/16 · 2 · course-sen201 · lab-legacy · 192.168.50.0/24 · In conflict · dns-shared · 10.99.0.0/24 · shared-dns · Shared to ml · Rows per page · 25 · 1–4 of 4 · lab-legacy is in conflict. An admin reserved 192.168.50.0/24 for the home LAN after this VPC was made. It keeps running; new Orbs can’t join it. · Details · Delete VPC

## N14

[Add subnet](N14-add-subnet.png) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · train-net · Healthy · More · Share · Owner project ml · 10.20.0.0/16 · Subnets · Sharing · Security groups · Virtual IPs · Activity · (2) · Add subnet · Name · Range · Addresses · Orbs · Gateway · NAT · train-a · 10.20.1.0/24 · 245 of 251 free · 2 · 10.20.1.1 · On · Rename · Delete · train-b · 10.20.2.0/24 · 249 of 251 free · 1 · 10.20.2.1 · Off · Networking / Add subnet · Cancel · train-net · 10.20.0.0/16 · subnet-20260731-1950 · 10.20.3.0/24 · Use a range inside train-net that does not overlap another subnet.

## N15

[Subnet range conflict](N15-subnet-range-conflict.png) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · train-net · Healthy · More · Share · Owner project ml · 10.20.0.0/16 · Subnets · Sharing · Security groups · Virtual IPs · Activity · (2) · Add subnet · Name · Range · Addresses · Orbs · Gateway · NAT · train-a · 10.20.1.0/24 · 245 of 251 free · 2 · 10.20.1.1 · On · Rename · Delete · train-b · 10.20.2.0/24 · 249 of 251 free · 1 · 10.20.2.1 · Off · Subnet range conflict · Create subnet · Close · Requested · 10.20.1.0/25 · Overlaps · train-a · 10.20.1.0/24 · Overlapping addresses · Choose an unused range in train-net. Verify availability before submitting. · All 128 requested addresses overlap · 256 addresses · 128 addresses · 10.20.1.0 · 10.20.1.128 · 10.20.1.255 · Edit subnet range

**Visual guidance** Align both CIDRs on the same address axis. Count all addresses, including reserved ones. Check the full authorized listSubnets result and keep server validation.

## N16

[Subnet in use](N16-subnet-in-use.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · train-net · Healthy · More · Share · Owner project ml · 10.20.0.0/16 · Subnets · Sharing · Security groups · Virtual IPs · Activity · (2) · Add subnet · Name · Range · Addresses · Orbs · Gateway · NAT · train-a · 10.20.1.0/24 · 245 of 251 free · 2 · 10.20.1.1 · On · Rename · Delete · train-b · 10.20.2.0/24 · 249 of 251 free · 1 · 10.20.2.1 · Off · Subnet in use · Delete subnet · Close · Subnet · Attached Orbs block deletion · Remove the resources using this subnet before deleting it. · Attached workloads · 2 Orbs · — · Back to subnet details

**Visual guidance** Show the subnet and its workload dependency without inventing names.

## N17

[Rename VPC](N17-rename-vpc.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · train-net · Healthy · More · Share · Owner project ml · 10.20.0.0/16 · Subnets · Sharing · Security groups · Virtual IPs · Activity · (2) · Add subnet · Name · Range · Addresses · Orbs · Gateway · NAT · train-a · 10.20.1.0/24 · 245 of 251 free · 2 · 10.20.1.1 · On · Rename · Delete · train-b · 10.20.2.0/24 · 249 of 251 free · 1 · 10.20.2.1 · Off · Rename VPC · Networking / Save name · Save name · Cancel · Current name · New name · training · 10.20.0.0/16 · The network range, subnets and connected resources stay the same.

## N18

[VPC in use](N18-vpc-in-use.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · Private networks are isolated. Different VPCs can use overlapping ranges. · (4) · Create VPC · Filter by name or range · Status · Name · Range · Subnets · Owner project · Shared with · default · 10.0.0.0/16 · 1 · — · Healthy · train-net · 10.20.0.0/16 · 2 · course-sen201 · lab-legacy · 192.168.50.0/24 · In conflict · dns-shared · 10.99.0.0/24 · shared-dns · Shared to ml · Rows per page · 25 · 1–4 of 4 · lab-legacy is in conflict. An admin reserved 192.168.50.0/24 for the home LAN after this VPC was made. It keeps running; new Orbs can’t join it. · Details · VPC in use · Delete VPC · Close · Network · Resources block deletion · Move or remove the workloads using this VPC first. Only the owner project can delete it. · Contains · 2 subnets · Back to VPC details

**Visual guidance** Distinguish subnet membership from sharing with another project.

## N19

[Delete empty VPC](N19-delete-empty-vpc.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · Private networks are isolated. Different VPCs can use overlapping ranges. · (4) · Create VPC · Filter by name or range · Status · Name · Range · Subnets · Owner project · Shared with · default · 10.0.0.0/16 · 1 · — · Healthy · train-net · 10.20.0.0/16 · 2 · course-sen201 · lab-legacy · 192.168.50.0/24 · In conflict · dns-shared · 10.99.0.0/24 · shared-dns · Shared to ml · Rows per page · 25 · 1–4 of 4 · lab-legacy is in conflict. An admin reserved 192.168.50.0/24 for the home LAN after this VPC was made. It keeps running; new Orbs can’t join it. · Details · Delete lab-legacy? · Delete VPC · Cancel · Remove all attached resources before deleting this VPC.

## N20

[Sharing in use](N20-sharing-in-use.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · train-net · Healthy · More · Share · Owner project ml · 10.20.0.0/16 · Subnets · Sharing · Security groups · Virtual IPs · Activity · Shared with · (1) · The whole VPC is shared. ml keeps the range, the quota and the right to delete it. · Share with project · Project · Their Orbs here · Shared · course-sen201 · 3 · 1 Dec 2026 by Tae · Remove sharing · Sharing in use · Stop sharing VPC · Close · Network · Active Orbs · Peer project still uses this network · The other project must move or remove its Orbs before you can stop sharing this VPC. · Shared VPC · 3 active Orbs · — · Back to VPC sharing

**Visual guidance** Trace the shared network to workloads in the consuming project.

## N21

[Security group actions](N21-security-group-actions.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Security groups · Firewall rules for Orbs. Inside a VPC everything is allowed by default; inbound from outside is blocked. · (4) · Create group · Filter groups · Name · Inbound rules · Outbound · Used by · From preset · default · 0 · All open · dev-1, train-3, db-1, web-1 · — · ssh · 1 · dev-1, train-3 · web · 3 · web-1, dev-1 · db-internal · db-1 · Rows per page · 25 · 1–4 of 4 · Delete group

## N22

[Create security group](N22-create-security-group.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Security groups · Firewall rules for Orbs. Inside a VPC everything is allowed by default; inbound from outside is blocked. · (4) · Create group · Filter groups · Name · Inbound rules · Outbound · Used by · From preset · default · 0 · All open · dev-1, train-3, db-1, web-1 · — · ssh · 1 · dev-1, train-3 · web · 3 · web-1, dev-1 · db-internal · db-1 · Rows per page · 25 · 1–4 of 4 · Create security group · Networking / Create group · Cancel · sg-20260731-1950 · Description · Monitoring traffic · The group belongs to one VPC. Add rules before attaching it to workloads.

## N23

[Rename security group](N23-rename-security-group.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Security groups · web · More · In default · used by web-1, dev-1 · Inbound rules · Outbound rules · Orbs · (3) · Add rule · Add from preset · Protocol · Ports · Source · Description · TCP · 80 · 0.0.0.0/0 · From preset web · Remove rule · 443 · 8080 · 10.0.1.0/24 · Dev server, added by Tae · Rename security group · Networking / Save name · Save name · Cancel · Group · New name · web-services · default · Existing assignments and rules stay with this group.

## N24

[Remove rule](N24-remove-rule.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Security groups · web · More · In default · used by web-1, dev-1 · Inbound rules · Outbound rules · Orbs · (3) · Add rule · Add from preset · Protocol · Ports · Source · Description · TCP · 80 · 0.0.0.0/0 · From preset web · Remove rule · 443 · 8080 · 10.0.1.0/24 · Dev server, added by Tae · Remove the TCP 8080 rule? · Cancel · Traffic from 10.0.1.0/24 to port 8080 will no longer be allowed by this rule. Check other groups attached to the same Orbs.

## N25

[Group in use](N25-group-in-use.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Security groups · Firewall rules for Orbs. Inside a VPC everything is allowed by default; inbound from outside is blocked. · (4) · Create group · Filter groups · Name · Inbound rules · Outbound · Used by · From preset · default · 0 · All open · dev-1, train-3, db-1, web-1 · — · ssh · 1 · dev-1, train-3 · web · 3 · web-1, dev-1 · db-internal · db-1 · Rows per page · 25 · 1–4 of 4 · Group in use · Close · Group · Attached to · Attached Orbs block deletion · Remove the group from both Orbs before deleting it. Check that the remaining rules still allow access. · Security group · Attached Orb · web-1 · dev-1 · Back to group details

**Visual guidance** Show each attached Orb before the group can be removed.

## N26

[Allocate pseudo public IP](N26-allocate-pseudo-public-ip.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Pseudo public IPs · LAN addresses that map 1:1 to an Orb. New Orbs get one by default. · Pseudo public IPs in ml · 3 of 5 · (3) · Assign to Orb · Filter addresses · Address · Pool · Orb · Private IP · Node · Since · 10.10.40.121 · home-lan · dev-1 · 10.0.1.21 · default · forge-1 · 2 Dec 2026 · Move · Copy · Release · 10.10.40.130 · train-3 · 10.0.1.30 · 28 Nov 2026 · 10.10.40.113 · web-1 · 10.0.1.13 · hestia · 18 Nov 2026 · Rows per page · 25 · 1–3 of 3 · 1 · Allocate pseudo public IP · Networking / Allocate · Allocate · Cancel · Attach to · Leave unassigned · Project · The allocation counts against the project quota until you release it back to the pool.

## N27

[Move pseudo public IP](N27-move-pseudo-public-ip.png) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Pseudo public IPs · LAN addresses that map 1:1 to an Orb. New Orbs get one by default. · Pseudo public IPs in ml · 3 of 5 · (3) · Assign to Orb · Filter addresses · Address · Pool · Orb · Private IP · Node · Since · 10.10.40.121 · home-lan · dev-1 · 10.0.1.21 · default · forge-1 · 2 Dec 2026 · Move · Copy · Release · 10.10.40.130 · train-3 · 10.0.1.30 · 28 Nov 2026 · 10.10.40.113 · web-1 · 10.0.1.13 · hestia · 18 Nov 2026 · Rows per page · 25 · 1–3 of 3 · 1 · Move pseudo public IP · Networking / Move address · Move address · Cancel · Current Orb · web-1 · hestia · New Orb · scratch-2 · hestia · Existing connections to web-1 can drop when the mapping changes. · Move 10.10.40.113 · scratch-2 · →

**Visual guidance** Compare the current and proposed Orb before transferring the address.

## N28

[Unassign address](N28-unassign-address.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Pseudo public IPs · LAN addresses that map 1:1 to an Orb. New Orbs get one by default. · Pseudo public IPs in ml · 3 of 5 · (3) · Assign to Orb · Filter addresses · Address · Pool · Orb · Private IP · Node · Since · 10.10.40.121 · home-lan · dev-1 · 10.0.1.21 · default · forge-1 · 2 Dec 2026 · Move · Copy · Release · 10.10.40.130 · train-3 · 10.0.1.30 · 28 Nov 2026 · 10.10.40.113 · web-1 · 10.0.1.13 · hestia · 18 Nov 2026 · Rows per page · 25 · 1–3 of 3 · 1 · Unassign 10.10.40.113 from web-1? · Unassign · Cancel · The address stays allocated to ml. Assign it to another Orb or release it to the pool later. · Now · web-1 · After · project ml · Unassigned · →

**Visual guidance** Show that the project keeps the address after unassignment.

## N29

[Release address](N29-release-address.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · Pseudo public IPs · LAN addresses that map 1:1 to an Orb. New Orbs get one by default. · Pseudo public IPs in ml · 3 of 5 · (3) · Assign to Orb · Filter addresses · Address · Pool · Orb · Private IP · Node · Since · 10.10.40.121 · home-lan · dev-1 · 10.0.1.21 · default · forge-1 · 2 Dec 2026 · Move · Copy · Release · 10.10.40.130 · train-3 · 10.0.1.30 · 28 Nov 2026 · 10.10.40.113 · web-1 · 10.0.1.13 · hestia · 18 Nov 2026 · Rows per page · 25 · 1–3 of 3 · 1 · Release 10.10.40.113 to home-lan? · Cancel · Once released, another workload can receive the address. Update any clients that still use it. · Now · project ml · After · home-lan · Available to others · →

**Visual guidance** Show return to the shared pool and loss of the allocation.

## N30

[Allowed Orbs](N30-allowed-orbs.png) · [Flow 6](../../flows/README.md#flow-6)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · train-net · Healthy · More · Share · Owner project ml · 10.20.0.0/16 · Subnets · Sharing · Security groups · Virtual IPs · Activity · (2) · Create virtual IP · Address · Subnet · Allowed Orbs · Held by · Status · 10.20.1.250 · train-a · lb-1, lb-2 · lb-1 · Held · Edit · Delete · 10.20.1.249 · nobody · Unheld · Networking / Save changes · Save changes · Cancel · Virtual IP · Current holder · Only selected Orbs on this subnet may hold the virtual IP. · Allowed · lb-2

**Visual guidance** Distinguish the current holder from eligible Orbs. Never infer failover order.

## N31

[Delete virtual IP](N31-delete-virtual-ip.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · VPC · VPCs · train-net · Healthy · More · Share · Owner project ml · 10.20.0.0/16 · Subnets · Sharing · Security groups · Virtual IPs · Activity · (2) · Create virtual IP · Address · Subnet · Allowed Orbs · Held by · Status · 10.20.1.250 · train-a · lb-1, lb-2 · lb-1 · Held · Edit · Delete · 10.20.1.249 · nobody · Unheld · Delete 10.20.1.249? · Delete IP · Cancel · This address has no current holder. Remove it from failover configurations before returning it to the subnet.

## N32

[DNS record actions](N32-dns-record-actions.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · DNS · Records · Names that resolve inside a VPC. Every Orb gets an A and a PTR record automatically. · VPC · train-net · (5) · Add record · Filter records · Type · Source · Name · Value · TTL · lb-1.train-net · A · 10.20.1.11 · 60 · Automatic · Copy · 11.1.20.10.in-addr.arpa · PTR · api.train-net · CNAME · 300 · Tae · Edit · _grpc._tcp.train-net · SRV · 10 5 50051 lb-1.train-net · Mai · Delete · TXT · "owner=ml" · Rows per page · 25 · 1–5 of 5 · 1 · Edit record

## N33

[Edit DNS record](N33-edit-dns-record.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · DNS · Records · Names that resolve inside a VPC. Every Orb gets an A and a PTR record automatically. · VPC · train-net · (5) · Add record · Filter records · Type · Source · Name · Value · TTL · lb-1.train-net · A · 10.20.1.11 · 60 · Automatic · Copy · 11.1.20.10.in-addr.arpa · PTR · api.train-net · CNAME · 300 · Tae · Edit · Delete · _grpc._tcp.train-net · SRV · 10 5 50051 lb-1.train-net · Mai · TXT · "owner=ml" · Rows per page · 25 · 1–5 of 5 · 1 · Edit DNS record · Networking / Save record · Save record · Cancel · api · lb-2.train-net · TTL in seconds · Clients may continue using the old value until their cached record expires.

## N34

[Delete DNS record](N34-delete-dns-record.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · DNS · Records · Names that resolve inside a VPC. Every Orb gets an A and a PTR record automatically. · VPC · train-net · (5) · Add record · Filter records · Type · Source · Name · Value · TTL · lb-1.train-net · A · 10.20.1.11 · 60 · Automatic · Copy · 11.1.20.10.in-addr.arpa · PTR · api.train-net · CNAME · 300 · Tae · Edit · Delete · _grpc._tcp.train-net · SRV · 10 5 50051 lb-1.train-net · Mai · TXT · "owner=ml" · Rows per page · 25 · 1–5 of 5 · 1 · Delete api.train-net? · Delete record · Cancel · This removes the manual CNAME. The A and PTR records created for lb-1 stay in place.

## N35

[Automatic DNS record](N35-automatic-dns-record.png)

Services · M · ml · Model training · Search resources, services and docs · / · 1 node down · TK · DNS · Records · Names that resolve inside a VPC. Every Orb gets an A and a PTR record automatically. · VPC · train-net · (5) · Add record · Filter records · Type · Source · Name · Value · TTL · lb-1.train-net · A · 10.20.1.11 · 60 · Automatic · Copy · 11.1.20.10.in-addr.arpa · PTR · api.train-net · CNAME · 300 · Tae · Edit · Delete · _grpc._tcp.train-net · SRV · 10 5 50051 lb-1.train-net · Mai · TXT · "owner=ml" · Rows per page · 25 · 1–5 of 5 · 1 · Automatic DNS record · DNS records · Close · Next step · Change the associated workload to update this record. Its reverse record follows the address.
