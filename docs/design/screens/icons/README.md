# Icons

Text extracted from design cells, including sample data and background layers. Check the linked image for visibility, position, state and icons.

## I1

[Service icons](I1-service-icons.png)

Service icons · Twelve icons, one per service. They appear where you pick or name a service: the Services menu, the top of the side menu, the service’s first page and dashboard shortcuts. · COMPUTE · Orb · Virtual machines, images, devices · Spark · Fast microVMs · from MVP 2 · Cube · Containers · from MVP 2 · STORAGE · Volume · Disks and snapshots · Backup · Off-node copies of disks · NETWORKING · VPC · Networks, security groups, IPs · DNS · Names inside your VPCs · OBSERVABILITY · Monitoring · Metrics explorer and alerts · Audit log · Who changed what, when · MANAGEMENT · Project · Quotas and settings · Identity · Members and SSH keys · ADMINISTRATION · Cluster · Nodes, pools, placement, users · On dark · SIZES · 16 px · Rail tooltip, search results · 18 px · Menus, metric picker · 24 px · Side menu header · 28 px · Page title · 48 px · Services menu tile, empty state

## I2

[Glyphs and logos](I2-glyphs-and-logos.png)

### Actions and feedback

Use the shared glyphs with visible labels. An icon inside a menu item inherits the label color and stays out of the accessibility tree. The whole row is one keyboard and pointer target. Keep the 16 px glyph column aligned with an 8 px gap before the label. Allow room for translated labels, eligibility counts and keyboard shortcuts.

| Context | Treatment | Reference |
| --- | --- | --- |
| Workload actions | Play, stop and restart convey power actions. A camera marks a snapshot and a terminal opens a console. | [Orb actions](../compute/README.md#c2) |
| Resource lifecycle | Use an X for detach or remove, a trash can for deletion and a power icon for disabling. Keep destructive labels explicit. | [Detach](../storage/README.md#s36) · [Delete](../storage/README.md#s35) |
| Drawer messages | Place one glyph beside the heading. Keep the explanation at full width. A warning marks a blocked action or failure, a check marks confirmed success and an information glyph introduces guidance. | [Blocked](../network/README.md#n15) · [Completed](../account/README.md#g26) · [In progress](../compute/README.md#c47) |
| Empty results | Use a neutral resource glyph for an empty collection and a filter glyph for a filtered result. State how to proceed. | [No images](../compute/README.md#c49) · [Filtered operations](../account/README.md#g28) |

Check both themes, disabled states and high contrast. Preserve the action name and keyboard focus when the icon is hidden. Keep service marks for service identity.

Interface glyphs · For actions, pages inside a service and table cells. 16 px in controls, 20 px in the rail. Color follows the text they sit with. · menu · grid · search · bell · help · chev-down · chev-right · chev-left · plus · minus · x · check · refresh · columns · kebab · filter2 · sort-down · expand · zoom · info · warning · copy · external · link · edit · trash · download · upload · play · stop · pause · restart · power · shell · terminal · eye · lock · key · token · user · folder · server · database · disk · cpu · memory · gpu · globe · shield · move · resize · camera · archive · layers · clock · calendar · chart · pin · star · settings · book · flask · quorum · logout · sun · moon · tag · Product logos · Images, recipes and sign-in providers show their owner’s logo (via Simple Icons), never a Nephos icon. · Ubuntu · Debian · Rocky Linux · AlmaLinux · Fedora · Alpine · Arch Linux · Docker · Python · Node.js · Go · Rust · NVIDIA driver · CUDA · GitHub · OpenID Connect

## I3

[Usage](I3-usage.png)

Where service icons go · A service icon names a service. Everything inside it borrows the parent’s icon or uses a glyph. · Services menu · Every service, with its icon. · Side menu header · The service you are in. · Service’s first page · Orbs, Volumes, VPCs … · Dashboard shortcuts · Recently used services. · Pages inside a service · Snapshots, Security groups … use a grey glyph. · Rows, buttons, tabs · Glyphs only, or nothing. · Settings like sizes or images · Not services. No service icon. · EXAMPLE · SECURITY GROUPS · VPC · VPCs · Security groups · Pseudo public IPs · ml › VPC › Security groups · The title has no icon: the menu already shows VPC. A glyph marks the page in the menu. · Pages and their service · Search results, notifications and the audit log show the parent icon. · Icon · Pages · Orb · Orbs · Images · Devices · Volume · Volumes · Snapshots · Backup · Backups · Restore points · VPCs · Security groups · Pseudo public IPs · Virtual IPs · DNS · Records · Monitoring · Metrics explorer · Alerts · Audit log · Event history · Identity · Members · SSH keys · Project · Quotas · Settings · Cluster · Nodes · Storage pools · Placement · Sizes · Recipes · Network … · Sizes, images and recipes are cluster settings, not services, so they never get an icon of their own.
