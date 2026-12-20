# v0.4.0 · First Orb

[Roadmap](../README.md)

Create through the exported dashboard. Boot on KVM, test watcher and writer permissions, attach and grow a disk, cold move, detach hardware and delete. Verify zero leaked allocations.

Order | Task | Package
---:|---|---
850 | [B25-createOrb-contract · Define request fixtures for createOrb](B25.md#b25-createorb-contract) | Orb creation and listing
851 | [B25-getOrb-contract · Define request fixtures for getOrb](B25.md#b25-getorb-contract) | Orb creation and listing
852 | [B25-listOrbs-contract · Define request fixtures for listOrbs](B25.md#b25-listorbs-contract) | Orb creation and listing
853 | [B26-restartOrb-contract · Define request fixtures for restartOrb](B26.md#b26-restartorb-contract) | Power and retry
854 | [B26-retryOrb-contract · Define request fixtures for retryOrb](B26.md#b26-retryorb-contract) | Power and retry
855 | [B26-startOrb-contract · Define request fixtures for startOrb](B26.md#b26-startorb-contract) | Power and retry
856 | [B26-stopOrb-contract · Define request fixtures for stopOrb](B26.md#b26-stoporb-contract) | Power and retry
857 | [B27-updateOrb-contract · Define request fixtures for updateOrb](B27.md#b27-updateorb-contract) | Orb edits and device detach
858 | [B27-updateOrbInterface-contract · Define request fixtures for updateOrbInterface](B27.md#b27-updateorbinterface-contract) | Orb edits and device detach
859 | [B28-getOrbSshConfig-contract · Define request fixtures for getOrbSshConfig](B28.md#b28-getorbsshconfig-contract) | Console and SSH
860 | [B28-openOrbConsole-contract · Define request fixtures for openOrbConsole](B28.md#b28-openorbconsole-contract) | Console and SSH
861 | [B29-moveOrb-contract · Define request fixtures for moveOrb](B29.md#b29-moveorb-contract) | Resize and cold move
862 | [B29-resizeOrb-contract · Define request fixtures for resizeOrb](B29.md#b29-resizeorb-contract) | Resize and cold move
863 | [B30-deleteOrb-contract · Define request fixtures for deleteOrb](B30.md#b30-deleteorb-contract) | Orb deletion
864 | [B31-createVolume-contract · Define request fixtures for createVolume](B31.md#b31-createvolume-contract) | Volume lifecycle
865 | [B31-deleteVolume-contract · Define request fixtures for deleteVolume](B31.md#b31-deletevolume-contract) | Volume lifecycle
866 | [B31-getVolume-contract · Define request fixtures for getVolume](B31.md#b31-getvolume-contract) | Volume lifecycle
867 | [B31-growVolume-contract · Define request fixtures for growVolume](B31.md#b31-growvolume-contract) | Volume lifecycle
868 | [B31-listVolumes-contract · Define request fixtures for listVolumes](B31.md#b31-listvolumes-contract) | Volume lifecycle
869 | [B31-updateVolume-contract · Define request fixtures for updateVolume](B31.md#b31-updatevolume-contract) | Volume lifecycle
870 | [B32-attachVolume-contract · Define request fixtures for attachVolume](B32.md#b32-attachvolume-contract) | Disk attachments
871 | [B32-detachVolume-contract · Define request fixtures for detachVolume](B32.md#b32-detachvolume-contract) | Disk attachments
877 | [B31-createVolume-handler · Implement createVolume](B31.md#b31-createvolume-handler) | Volume lifecycle
878 | [B31-createVolume-errors · Verify rejected requests for createVolume](B31.md#b31-createvolume-errors) | Volume lifecycle
879 | [B31-createVolume-job · Verify job recovery for createVolume](B31.md#b31-createvolume-job) | Volume lifecycle
880 | [B31-deleteVolume-handler · Implement deleteVolume](B31.md#b31-deletevolume-handler) | Volume lifecycle
881 | [B31-deleteVolume-errors · Verify rejected requests for deleteVolume](B31.md#b31-deletevolume-errors) | Volume lifecycle
882 | [B31-deleteVolume-job · Verify job recovery for deleteVolume](B31.md#b31-deletevolume-job) | Volume lifecycle
883 | [B31-getVolume-handler · Implement getVolume](B31.md#b31-getvolume-handler) | Volume lifecycle
884 | [B31-getVolume-errors · Verify rejected requests for getVolume](B31.md#b31-getvolume-errors) | Volume lifecycle
885 | [B31-growVolume-handler · Implement growVolume](B31.md#b31-growvolume-handler) | Volume lifecycle
886 | [B31-growVolume-errors · Verify rejected requests for growVolume](B31.md#b31-growvolume-errors) | Volume lifecycle
887 | [B31-growVolume-job · Verify job recovery for growVolume](B31.md#b31-growvolume-job) | Volume lifecycle
888 | [B31-listVolumes-handler · Implement listVolumes](B31.md#b31-listvolumes-handler) | Volume lifecycle
889 | [B31-listVolumes-errors · Verify rejected requests for listVolumes](B31.md#b31-listvolumes-errors) | Volume lifecycle
890 | [B31-updateVolume-handler · Implement updateVolume](B31.md#b31-updatevolume-handler) | Volume lifecycle
891 | [B31-updateVolume-errors · Verify rejected requests for updateVolume](B31.md#b31-updatevolume-errors) | Volume lifecycle
900 | [B25-createOrb-quota · Validate quota before placement](B25.md#b25-createorb-quota) | Orb creation and listing
901 | [B25-createOrb-placement · Resolve an eligible guest placement](B25.md#b25-createorb-placement) | Orb creation and listing
902 | [B25-createOrb-key · Separate first response from replay](B25.md#b25-createorb-key) | Orb creation and listing
903 | [B25-createOrb-handler · Implement createOrb](B25.md#b25-createorb-handler) | Orb creation and listing
904 | [B25-createOrb-errors · Verify rejected requests for createOrb](B25.md#b25-createorb-errors) | Orb creation and listing
905 | [B25-createOrb-job · Verify job recovery for createOrb](B25.md#b25-createorb-job) | Orb creation and listing
906 | [B25-getOrb-handler · Implement getOrb](B25.md#b25-getorb-handler) | Orb creation and listing
907 | [B25-getOrb-errors · Verify rejected requests for getOrb](B25.md#b25-getorb-errors) | Orb creation and listing
908 | [B25-listOrbs-handler · Implement listOrbs](B25.md#b25-listorbs-handler) | Orb creation and listing
909 | [B25-listOrbs-errors · Verify rejected requests for listOrbs](B25.md#b25-listorbs-errors) | Orb creation and listing
910 | [B26-restartOrb-handler · Implement restartOrb](B26.md#b26-restartorb-handler) | Power and retry
911 | [B26-restartOrb-errors · Verify rejected requests for restartOrb](B26.md#b26-restartorb-errors) | Power and retry
912 | [B26-restartOrb-job · Verify job recovery for restartOrb](B26.md#b26-restartorb-job) | Power and retry
913 | [B26-retryOrb-handler · Implement retryOrb](B26.md#b26-retryorb-handler) | Power and retry
914 | [B26-retryOrb-errors · Verify rejected requests for retryOrb](B26.md#b26-retryorb-errors) | Power and retry
915 | [B26-retryOrb-job · Verify job recovery for retryOrb](B26.md#b26-retryorb-job) | Power and retry
916 | [B26-startOrb-handler · Implement startOrb](B26.md#b26-startorb-handler) | Power and retry
917 | [B26-startOrb-errors · Verify rejected requests for startOrb](B26.md#b26-startorb-errors) | Power and retry
918 | [B26-startOrb-job · Verify job recovery for startOrb](B26.md#b26-startorb-job) | Power and retry
919 | [B26-stopOrb-handler · Implement stopOrb](B26.md#b26-stoporb-handler) | Power and retry
920 | [B26-stopOrb-errors · Verify rejected requests for stopOrb](B26.md#b26-stoporb-errors) | Power and retry
921 | [B26-stopOrb-job · Verify job recovery for stopOrb](B26.md#b26-stoporb-job) | Power and retry
922 | [B27-updateOrb-handler · Implement updateOrb](B27.md#b27-updateorb-handler) | Orb edits and device detach
923 | [B27-updateOrb-errors · Verify rejected requests for updateOrb](B27.md#b27-updateorb-errors) | Orb edits and device detach
924 | [B27-updateOrbInterface-handler · Implement updateOrbInterface](B27.md#b27-updateorbinterface-handler) | Orb edits and device detach
925 | [B27-updateOrbInterface-errors · Verify rejected requests for updateOrbInterface](B27.md#b27-updateorbinterface-errors) | Orb edits and device detach
926 | [B30-deleteOrb-handler · Implement deleteOrb](B30.md#b30-deleteorb-handler) | Orb deletion
927 | [B30-deleteOrb-errors · Verify rejected requests for deleteOrb](B30.md#b30-deleteorb-errors) | Orb deletion
928 | [B30-deleteOrb-job · Verify job recovery for deleteOrb](B30.md#b30-deleteorb-job) | Orb deletion
929 | [B32-attachVolume-handler · Implement attachVolume](B32.md#b32-attachvolume-handler) | Disk attachments
930 | [B32-attachVolume-errors · Verify rejected requests for attachVolume](B32.md#b32-attachvolume-errors) | Disk attachments
931 | [B32-attachVolume-job · Verify job recovery for attachVolume](B32.md#b32-attachvolume-job) | Disk attachments
932 | [B32-detachVolume-handler · Implement detachVolume](B32.md#b32-detachvolume-handler) | Disk attachments
933 | [B32-detachVolume-errors · Verify rejected requests for detachVolume](B32.md#b32-detachvolume-errors) | Disk attachments
934 | [B32-detachVolume-job · Verify job recovery for detachVolume](B32.md#b32-detachvolume-job) | Disk attachments
939 | [B28-getOrbSshConfig-handler · Implement getOrbSshConfig](B28.md#b28-getorbsshconfig-handler) | Console and SSH
940 | [B28-getOrbSshConfig-errors · Verify rejected requests for getOrbSshConfig](B28.md#b28-getorbsshconfig-errors) | Console and SSH
941 | [B28-openOrbConsole-handler · Implement openOrbConsole](B28.md#b28-openorbconsole-handler) | Console and SSH
942 | [B28-openOrbConsole-errors · Verify rejected requests for openOrbConsole](B28.md#b28-openorbconsole-errors) | Console and SSH
947 | [B29-moveOrb-handler · Implement moveOrb](B29.md#b29-moveorb-handler) | Resize and cold move
948 | [B29-moveOrb-errors · Verify rejected requests for moveOrb](B29.md#b29-moveorb-errors) | Resize and cold move
949 | [B29-moveOrb-job · Verify job recovery for moveOrb](B29.md#b29-moveorb-job) | Resize and cold move
950 | [B29-resizeOrb-handler · Implement resizeOrb](B29.md#b29-resizeorb-handler) | Resize and cold move
951 | [B29-resizeOrb-errors · Verify rejected requests for resizeOrb](B29.md#b29-resizeorb-errors) | Resize and cold move
952 | [B29-resizeOrb-job · Verify job recovery for resizeOrb](B29.md#b29-resizeorb-job) | Resize and cold move
953 | [U25-C1 · Render C1 Orbs](U25.md#u25-c1) | Orb creation and listing
954 | [I08-C1 · Exercise C1 Orbs](I08.md#i08-c1) | Orb lifecycle integration
955 | [U25-C10 · Render C10 Private key shown once](U25.md#u25-c10) | Orb creation and listing
956 | [I08-C10 · Exercise C10 Private key shown once](I08.md#i08-c10) | Orb lifecycle integration
957 | [U25-C11 · Render C11 Creating](U25.md#u25-c11) | Orb creation and listing
958 | [I08-C11 · Exercise C11 Creating](I08.md#i08-c11) | Orb lifecycle integration
959 | [U25-C12 · Render C12 Orb details](U25.md#u25-c12) | Orb creation and listing
960 | [I08-C12 · Exercise C12 Orb details](I08.md#i08-c12) | Orb lifecycle integration
961 | [U25-C30 · Render C30 Unknown](U25.md#u25-c30) | Orb creation and listing
962 | [I08-C30 · Exercise C30 Unknown](I08.md#i08-c30) | Orb lifecycle integration
963 | [U25-C31 · Render C31 Failed](U25.md#u25-c31) | Orb creation and listing
964 | [I08-C31 · Exercise C31 Failed](I08.md#i08-c31) | Orb lifecycle integration
965 | [U25-C4 · Render C4 Filter by status](U25.md#u25-c4) | Orb creation and listing
966 | [I08-C4 · Exercise C4 Filter by status](I08.md#i08-c4) | Orb lifecycle integration
967 | [U25-C5 · Render C5 Create Orb · name, image, size](U25.md#u25-c5) | Orb creation and listing
968 | [I08-C5 · Exercise C5 Create Orb · name, image, size](I08.md#i08-c5) | Orb lifecycle integration
969 | [U25-C6 · Render C6 Create Orb · network and access](U25.md#u25-c6) | Orb creation and listing
970 | [I08-C6 · Exercise C6 Create Orb · network and access](I08.md#i08-c6) | Orb lifecycle integration
971 | [U25-C7 · Render C7 Create Orb · advanced](U25.md#u25-c7) | Orb creation and listing
972 | [I08-C7 · Exercise C7 Create Orb · advanced](I08.md#i08-c7) | Orb lifecycle integration
973 | [U25-C8 · Render C8 Create Orb · GPU device](U25.md#u25-c8) | Orb creation and listing
974 | [I08-C8 · Exercise C8 Create Orb · GPU device](I08.md#i08-c8) | Orb lifecycle integration
975 | [U25-C9 · Render C9 Create Orb · errors](U25.md#u25-c9) | Orb creation and listing
976 | [I08-C9 · Exercise C9 Create Orb · errors](I08.md#i08-c9) | Orb lifecycle integration
977 | [U26-C2 · Render C2 Orb row menu](U26.md#u26-c2) | Power and retry
978 | [I08-C2 · Exercise C2 Orb row menu](I08.md#i08-c2) | Orb lifecycle integration
979 | [U26-C25 · Render C25 Stop](U26.md#u26-c25) | Power and retry
980 | [I08-C25 · Exercise C25 Stop](I08.md#i08-c25) | Orb lifecycle integration
981 | [U26-C3 · Render C3 Bulk actions](U26.md#u26-c3) | Power and retry
982 | [I08-C3 · Exercise C3 Bulk actions](I08.md#i08-c3) | Orb lifecycle integration
983 | [U26-C34 · Render C34 Restart Orb](U26.md#u26-c34) | Power and retry
984 | [I08-C34 · Exercise C34 Restart Orb](I08.md#i08-c34) | Orb lifecycle integration
985 | [U26-C38 · Render C38 Retry placement](U26.md#u26-c38) | Power and retry
986 | [I08-C38 · Exercise C38 Retry placement](I08.md#i08-c38) | Orb lifecycle integration
987 | [U26-C44 · Render C44 Stop progress](U26.md#u26-c44) | Power and retry
988 | [I08-C44 · Exercise C44 Stop progress](I08.md#i08-c44) | Orb lifecycle integration
989 | [U26-C45 · Render C45 Start progress](U26.md#u26-c45) | Power and retry
990 | [I08-C45 · Exercise C45 Start progress](I08.md#i08-c45) | Orb lifecycle integration
991 | [U26-C46 · Render C46 Restart progress](U26.md#u26-c46) | Power and retry
992 | [I08-C46 · Exercise C46 Restart progress](I08.md#i08-c46) | Orb lifecycle integration
993 | [U26-C48 · Render C48 Retry progress](U26.md#u26-c48) | Power and retry
994 | [I08-C48 · Exercise C48 Retry progress](I08.md#i08-c48) | Orb lifecycle integration
995 | [U26-C52 · Render C52 Failed Orb actions](U26.md#u26-c52) | Power and retry
996 | [I08-C52 · Exercise C52 Failed Orb actions](I08.md#i08-c52) | Orb lifecycle integration
997 | [U26-C53 · Render C53 Unknown Orb actions](U26.md#u26-c53) | Power and retry
998 | [I08-C53 · Exercise C53 Unknown Orb actions](I08.md#i08-c53) | Orb lifecycle integration
999 | [U27-C22 · Render C22 Networking](U27.md#u27-c22) | Orb edits and device detach
1000 | [I08-C22 · Exercise C22 Networking](I08.md#i08-c22) | Orb lifecycle integration
1001 | [U27-C35 · Render C35 Edit labels](U27.md#u27-c35) | Orb edits and device detach
1002 | [I08-C35 · Exercise C35 Edit labels](I08.md#i08-c35) | Orb lifecycle integration
1003 | [U27-C36 · Render C36 Edit security groups](U27.md#u27-c36) | Orb edits and device detach
1004 | [I08-C36 · Exercise C36 Edit security groups](I08.md#i08-c36) | Orb lifecycle integration
1005 | [U27-C51 · Render C51 Stopped Orb actions](U27.md#u27-c51) | Orb edits and device detach
1006 | [I08-C51 · Exercise C51 Stopped Orb actions](I08.md#i08-c51) | Orb lifecycle integration
1007 | [U28-C13 · Render C13 Connect menu](U28.md#u28-c13) | Console and SSH
1008 | [I09-C13 · Exercise C13 Connect menu](I09.md#i09-c13) | Console and relocation integration
1009 | [U28-C19 · Render C19 Console](U28.md#u28-c19) | Console and SSH
1010 | [I09-C19 · Exercise C19 Console](I09.md#i09-c19) | Console and relocation integration
1011 | [U28-C20 · Render C20 Console · SSH keys only](U28.md#u28-c20) | Console and SSH
1012 | [I09-C20 · Exercise C20 Console · SSH keys only](I09.md#i09-c20) | Console and relocation integration
1013 | [U28-C37 · Render C37 SSH connection](U28.md#u28-c37) | Console and SSH
1014 | [I09-C37 · Exercise C37 SSH connection](I09.md#i09-c37) | Console and relocation integration
1015 | [U29-C14 · Render C14 More menu](U29.md#u29-c14) | Resize and cold move
1016 | [I09-C14 · Exercise C14 More menu](I09.md#i09-c14) | Console and relocation integration
1017 | [U29-C26 · Render C26 Resize](U29.md#u29-c26) | Resize and cold move
1018 | [I09-C26 · Exercise C26 Resize](I09.md#i09-c26) | Console and relocation integration
1019 | [U29-C27 · Render C27 Move to node](U29.md#u29-c27) | Resize and cold move
1020 | [I09-C27 · Exercise C27 Move to node](I09.md#i09-c27) | Console and relocation integration
1021 | [U29-C28 · Render C28 Change refused without quorum](U29.md#u29-c28) | Resize and cold move
1022 | [I09-C28 · Exercise C28 Change refused without quorum](I09.md#i09-c28) | Console and relocation integration
1023 | [U29-C39 · Render C39 Cold move](U29.md#u29-c39) | Resize and cold move
1024 | [I09-C39 · Exercise C39 Cold move](I09.md#i09-c39) | Console and relocation integration
1025 | [U29-C40 · Render C40 Move interrupted](U29.md#u29-c40) | Resize and cold move
1026 | [I09-C40 · Exercise C40 Move interrupted](I09.md#i09-c40) | Console and relocation integration
1027 | [U29-C41 · Render C41 Resize in progress](U29.md#u29-c41) | Resize and cold move
1028 | [I09-C41 · Exercise C41 Resize in progress](I09.md#i09-c41) | Console and relocation integration
1029 | [U29-C42 · Render C42 Resize needs a stop](U29.md#u29-c42) | Resize and cold move
1030 | [I09-C42 · Exercise C42 Resize needs a stop](I09.md#i09-c42) | Console and relocation integration
1031 | [I09-flow · Verify Console and relocation integration](I09.md#i09-flow) | Console and relocation integration
1032 | [U30-C29 · Render C29 Delete Orb](U30.md#u30-c29) | Orb deletion
1033 | [I08-C29 · Exercise C29 Delete Orb](I08.md#i08-c29) | Orb lifecycle integration
1034 | [U30-C47 · Render C47 Delete progress](U30.md#u30-c47) | Orb deletion
1035 | [I08-C47 · Exercise C47 Delete progress](I08.md#i08-c47) | Orb lifecycle integration
1036 | [I08-flow · Verify Orb lifecycle integration](I08.md#i08-flow) | Orb lifecycle integration
1037 | [U31-S1 · Render S1 Volumes](U31.md#u31-s1) | Volume lifecycle
1038 | [I10-S1 · Exercise S1 Volumes](I10.md#i10-s1) | Storage integration
1039 | [U31-S11 · Render S11 Edit volume](U31.md#u31-s11) | Volume lifecycle
1040 | [I10-S11 · Exercise S11 Edit volume](I10.md#i10-s11) | Storage integration
1041 | [U31-S12 · Render S12 Delete volume](U31.md#u31-s12) | Volume lifecycle
1042 | [I10-S12 · Exercise S12 Delete volume](I10.md#i10-s12) | Storage integration
1043 | [U31-S2 · Render S2 Create volume](U31.md#u31-s2) | Volume lifecycle
1044 | [I10-S2 · Exercise S2 Create volume](I10.md#i10-s2) | Storage integration
1045 | [U31-S22 · Render S22 Volume creation](U31.md#u31-s22) | Volume lifecycle
1046 | [I10-S22 · Exercise S22 Volume creation](I10.md#i10-s22) | Storage integration
1047 | [U31-S23 · Render S23 Volume deletion](U31.md#u31-s23) | Volume lifecycle
1048 | [I10-S23 · Exercise S23 Volume deletion](I10.md#i10-s23) | Storage integration
1049 | [U31-S26 · Render S26 Growth progress](U31.md#u31-s26) | Volume lifecycle
1050 | [I10-S26 · Exercise S26 Growth progress](I10.md#i10-s26) | Storage integration
1051 | [U31-S3 · Render S3 Volume details](U31.md#u31-s3) | Volume lifecycle
1052 | [I10-S3 · Exercise S3 Volume details](I10.md#i10-s3) | Storage integration
1053 | [U31-S35 · Render S35 Detached volume actions](U31.md#u31-s35) | Volume lifecycle
1054 | [I10-S35 · Exercise S35 Detached volume actions](I10.md#i10-s35) | Storage integration
1055 | [U31-S5 · Render S5 Grow volume](U31.md#u31-s5) | Volume lifecycle
1056 | [I10-S5 · Exercise S5 Grow volume](I10.md#i10-s5) | Storage integration
1057 | [U32-C21 · Render C21 Disks](U32.md#u32-c21) | Disk attachments
1058 | [I10-C21 · Exercise C21 Disks](I10.md#i10-c21) | Storage integration
1059 | [U32-S13 · Render S13 Detach volume](U32.md#u32-s13) | Disk attachments
1060 | [I10-S13 · Exercise S13 Detach volume](I10.md#i10-s13) | Storage integration
1061 | [U32-S17 · Render S17 Wrong node](U32.md#u32-s17) | Disk attachments
1062 | [I10-S17 · Exercise S17 Wrong node](I10.md#i10-s17) | Storage integration
1063 | [U32-S24 · Render S24 Attachment progress](U32.md#u32-s24) | Disk attachments
1064 | [I10-S24 · Exercise S24 Attachment progress](I10.md#i10-s24) | Storage integration
1065 | [U32-S25 · Render S25 Detachment progress](U32.md#u32-s25) | Disk attachments
1066 | [I10-S25 · Exercise S25 Detachment progress](I10.md#i10-s25) | Storage integration
1067 | [U32-S36 · Render S36 Attached data volume actions](U32.md#u32-s36) | Disk attachments
1068 | [I10-S36 · Exercise S36 Attached data volume actions](I10.md#i10-s36) | Storage integration
1069 | [U32-S4 · Render S4 Attach volume](U32.md#u32-s4) | Disk attachments
1070 | [I10-S4 · Exercise S4 Attach volume](I10.md#i10-s4) | Storage integration
1071 | [I10-flow · Verify Storage integration](I10.md#i10-flow) | Storage integration
1072 | [R4-demo · Demonstrate v0.4.0](R4.md#r4-demo) | First Orb
1073 | [R4-evidence · Check evidence for v0.4.0](R4.md#r4-evidence) | First Orb
1074 | [R4-ship · Record approved release v0.4.0](R4.md#r4-ship) | First Orb
