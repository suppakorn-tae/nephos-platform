# v0.3.0 · Provisioning prerequisites

[Roadmap](../README.md)

Enroll a worker, configure storage, enable a verified image and select placement. Race allocations. Confirm isolated networks, VIP takeover, nested reservation recovery and device inventory.

Order | Task | Package
---:|---|---
404 | [B12-createJoinToken-contract · Define request fixtures for createJoinToken](B12.md#b12-createjointoken-contract) | Node enrollment
405 | [B12-getNode-contract · Define request fixtures for getNode](B12.md#b12-getnode-contract) | Node enrollment
406 | [B12-listNodeInterfaces-contract · Define request fixtures for listNodeInterfaces](B12.md#b12-listnodeinterfaces-contract) | Node enrollment
407 | [B12-listNodes-contract · Define request fixtures for listNodes](B12.md#b12-listnodes-contract) | Node enrollment
408 | [B12-listNodesSummary-contract · Define request fixtures for listNodesSummary](B12.md#b12-listnodessummary-contract) | Node enrollment
409 | [B12-removeNode-contract · Define request fixtures for removeNode](B12.md#b12-removenode-contract) | Node enrollment
410 | [B12-updateNode-contract · Define request fixtures for updateNode](B12.md#b12-updatenode-contract) | Node enrollment
411 | [B13-listPoolsSummary-contract · Define request fixtures for listPoolsSummary](B13.md#b13-listpoolssummary-contract) | Pool configuration
412 | [B13-listStoragePools-contract · Define request fixtures for listStoragePools](B13.md#b13-liststoragepools-contract) | Pool configuration
413 | [B13-updateStoragePool-contract · Define request fixtures for updateStoragePool](B13.md#b13-updatestoragepool-contract) | Pool configuration
414 | [B14-createRecipe-contract · Define request fixtures for createRecipe](B14.md#b14-createrecipe-contract) | Sizes and recipes
415 | [B14-createRecipe-handler · Implement createRecipe](B14.md#b14-createrecipe-handler) | Sizes and recipes
416 | [B14-createRecipe-errors · Verify rejected requests for createRecipe](B14.md#b14-createrecipe-errors) | Sizes and recipes
417 | [B14-createSize-contract · Define request fixtures for createSize](B14.md#b14-createsize-contract) | Sizes and recipes
418 | [B14-createSize-handler · Implement createSize](B14.md#b14-createsize-handler) | Sizes and recipes
419 | [B14-createSize-errors · Verify rejected requests for createSize](B14.md#b14-createsize-errors) | Sizes and recipes
420 | [B14-deleteRecipe-contract · Define request fixtures for deleteRecipe](B14.md#b14-deleterecipe-contract) | Sizes and recipes
421 | [B14-deleteRecipe-handler · Implement deleteRecipe](B14.md#b14-deleterecipe-handler) | Sizes and recipes
422 | [B14-deleteRecipe-errors · Verify rejected requests for deleteRecipe](B14.md#b14-deleterecipe-errors) | Sizes and recipes
423 | [B14-deleteSize-contract · Define request fixtures for deleteSize](B14.md#b14-deletesize-contract) | Sizes and recipes
424 | [B14-deleteSize-handler · Implement deleteSize](B14.md#b14-deletesize-handler) | Sizes and recipes
425 | [B14-deleteSize-errors · Verify rejected requests for deleteSize](B14.md#b14-deletesize-errors) | Sizes and recipes
426 | [B14-getRecipeFile-contract · Define request fixtures for getRecipeFile](B14.md#b14-getrecipefile-contract) | Sizes and recipes
427 | [B14-getRecipeFile-handler · Implement getRecipeFile](B14.md#b14-getrecipefile-handler) | Sizes and recipes
428 | [B14-getRecipeFile-errors · Verify rejected requests for getRecipeFile](B14.md#b14-getrecipefile-errors) | Sizes and recipes
429 | [B14-listRecipes-contract · Define request fixtures for listRecipes](B14.md#b14-listrecipes-contract) | Sizes and recipes
430 | [B14-listRecipes-handler · Implement listRecipes](B14.md#b14-listrecipes-handler) | Sizes and recipes
431 | [B14-listRecipes-errors · Verify rejected requests for listRecipes](B14.md#b14-listrecipes-errors) | Sizes and recipes
432 | [B14-listSizes-contract · Define request fixtures for listSizes](B14.md#b14-listsizes-contract) | Sizes and recipes
433 | [B14-listSizes-handler · Implement listSizes](B14.md#b14-listsizes-handler) | Sizes and recipes
434 | [B14-listSizes-errors · Verify rejected requests for listSizes](B14.md#b14-listsizes-errors) | Sizes and recipes
435 | [B14-setRecipeFile-contract · Define request fixtures for setRecipeFile](B14.md#b14-setrecipefile-contract) | Sizes and recipes
436 | [B14-setRecipeFile-handler · Implement setRecipeFile](B14.md#b14-setrecipefile-handler) | Sizes and recipes
437 | [B14-setRecipeFile-errors · Verify rejected requests for setRecipeFile](B14.md#b14-setrecipefile-errors) | Sizes and recipes
438 | [B14-updateSize-contract · Define request fixtures for updateSize](B14.md#b14-updatesize-contract) | Sizes and recipes
439 | [B14-updateSize-handler · Implement updateSize](B14.md#b14-updatesize-handler) | Sizes and recipes
440 | [B14-updateSize-errors · Verify rejected requests for updateSize](B14.md#b14-updatesize-errors) | Sizes and recipes
441 | [B15-enableImageRelease-contract · Define request fixtures for enableImageRelease](B15.md#b15-enableimagerelease-contract) | Image catalog
442 | [B15-getImage-contract · Define request fixtures for getImage](B15.md#b15-getimage-contract) | Image catalog
443 | [B15-listAdminImages-contract · Define request fixtures for listAdminImages](B15.md#b15-listadminimages-contract) | Image catalog
444 | [B15-listCatalogReleases-contract · Define request fixtures for listCatalogReleases](B15.md#b15-listcatalogreleases-contract) | Image catalog
445 | [B15-listImageDestinations-contract · Define request fixtures for listImageDestinations](B15.md#b15-listimagedestinations-contract) | Image catalog
446 | [B15-listImages-contract · Define request fixtures for listImages](B15.md#b15-listimages-contract) | Image catalog
447 | [B15-refreshImageCatalog-contract · Define request fixtures for refreshImageCatalog](B15.md#b15-refreshimagecatalog-contract) | Image catalog
448 | [B16-createImage-contract · Define request fixtures for createImage](B16.md#b16-createimage-contract) | Custom image import
449 | [B16-deleteImage-contract · Define request fixtures for deleteImage](B16.md#b16-deleteimage-contract) | Custom image import
450 | [B16-updateImage-contract · Define request fixtures for updateImage](B16.md#b16-updateimage-contract) | Custom image import
451 | [B16-uploadImageFile-contract · Define request fixtures for uploadImageFile](B16.md#b16-uploadimagefile-contract) | Custom image import
452 | [B17-listDevices-contract · Define request fixtures for listDevices](B17.md#b17-listdevices-contract) | Device assignment
453 | [B17-listProjectDevices-contract · Define request fixtures for listProjectDevices](B17.md#b17-listprojectdevices-contract) | Device assignment
454 | [B17-updateDevice-contract · Define request fixtures for updateDevice](B17.md#b17-updatedevice-contract) | Device assignment
455 | [B18-createIpPool-contract · Define request fixtures for createIpPool](B18.md#b18-createippool-contract) | Reserved ranges and IP pools
456 | [B18-createIpPool-handler · Implement createIpPool](B18.md#b18-createippool-handler) | Reserved ranges and IP pools
457 | [B18-createIpPool-errors · Verify rejected requests for createIpPool](B18.md#b18-createippool-errors) | Reserved ranges and IP pools
458 | [B18-createReservedRange-contract · Define request fixtures for createReservedRange](B18.md#b18-createreservedrange-contract) | Reserved ranges and IP pools
459 | [B18-createReservedRange-handler · Implement createReservedRange](B18.md#b18-createreservedrange-handler) | Reserved ranges and IP pools
460 | [B18-createReservedRange-errors · Verify rejected requests for createReservedRange](B18.md#b18-createreservedrange-errors) | Reserved ranges and IP pools
461 | [B18-deleteIpPool-contract · Define request fixtures for deleteIpPool](B18.md#b18-deleteippool-contract) | Reserved ranges and IP pools
462 | [B18-deleteIpPool-handler · Implement deleteIpPool](B18.md#b18-deleteippool-handler) | Reserved ranges and IP pools
463 | [B18-deleteIpPool-errors · Verify rejected requests for deleteIpPool](B18.md#b18-deleteippool-errors) | Reserved ranges and IP pools
464 | [B18-deleteReservedRange-contract · Define request fixtures for deleteReservedRange](B18.md#b18-deletereservedrange-contract) | Reserved ranges and IP pools
465 | [B18-deleteReservedRange-handler · Implement deleteReservedRange](B18.md#b18-deletereservedrange-handler) | Reserved ranges and IP pools
466 | [B18-deleteReservedRange-errors · Verify rejected requests for deleteReservedRange](B18.md#b18-deletereservedrange-errors) | Reserved ranges and IP pools
467 | [B18-getIpPool-contract · Define request fixtures for getIpPool](B18.md#b18-getippool-contract) | Reserved ranges and IP pools
468 | [B18-getIpPool-handler · Implement getIpPool](B18.md#b18-getippool-handler) | Reserved ranges and IP pools
469 | [B18-getIpPool-errors · Verify rejected requests for getIpPool](B18.md#b18-getippool-errors) | Reserved ranges and IP pools
470 | [B18-getReservedRange-contract · Define request fixtures for getReservedRange](B18.md#b18-getreservedrange-contract) | Reserved ranges and IP pools
471 | [B18-getReservedRange-handler · Implement getReservedRange](B18.md#b18-getreservedrange-handler) | Reserved ranges and IP pools
472 | [B18-getReservedRange-errors · Verify rejected requests for getReservedRange](B18.md#b18-getreservedrange-errors) | Reserved ranges and IP pools
473 | [B18-listAdminIpPools-contract · Define request fixtures for listAdminIpPools](B18.md#b18-listadminippools-contract) | Reserved ranges and IP pools
474 | [B18-listAdminIpPools-handler · Implement listAdminIpPools](B18.md#b18-listadminippools-handler) | Reserved ranges and IP pools
475 | [B18-listAdminIpPools-errors · Verify rejected requests for listAdminIpPools](B18.md#b18-listadminippools-errors) | Reserved ranges and IP pools
476 | [B18-listIpPools-contract · Define request fixtures for listIpPools](B18.md#b18-listippools-contract) | Reserved ranges and IP pools
477 | [B18-listIpPools-handler · Implement listIpPools](B18.md#b18-listippools-handler) | Reserved ranges and IP pools
478 | [B18-listIpPools-errors · Verify rejected requests for listIpPools](B18.md#b18-listippools-errors) | Reserved ranges and IP pools
479 | [B18-listReservedRanges-contract · Define request fixtures for listReservedRanges](B18.md#b18-listreservedranges-contract) | Reserved ranges and IP pools
480 | [B18-listReservedRanges-handler · Implement listReservedRanges](B18.md#b18-listreservedranges-handler) | Reserved ranges and IP pools
481 | [B18-listReservedRanges-errors · Verify rejected requests for listReservedRanges](B18.md#b18-listreservedranges-errors) | Reserved ranges and IP pools
482 | [B18-updateIpPool-contract · Define request fixtures for updateIpPool](B18.md#b18-updateippool-contract) | Reserved ranges and IP pools
483 | [B18-updateIpPool-handler · Implement updateIpPool](B18.md#b18-updateippool-handler) | Reserved ranges and IP pools
484 | [B18-updateIpPool-errors · Verify rejected requests for updateIpPool](B18.md#b18-updateippool-errors) | Reserved ranges and IP pools
485 | [B19-createSubnet-contract · Define request fixtures for createSubnet](B19.md#b19-createsubnet-contract) | VPCs and subnets
486 | [B19-createVpc-contract · Define request fixtures for createVpc](B19.md#b19-createvpc-contract) | VPCs and subnets
487 | [B19-deleteSubnet-contract · Define request fixtures for deleteSubnet](B19.md#b19-deletesubnet-contract) | VPCs and subnets
488 | [B19-deleteVpc-contract · Define request fixtures for deleteVpc](B19.md#b19-deletevpc-contract) | VPCs and subnets
489 | [B19-getVpc-contract · Define request fixtures for getVpc](B19.md#b19-getvpc-contract) | VPCs and subnets
490 | [B19-listSubnets-contract · Define request fixtures for listSubnets](B19.md#b19-listsubnets-contract) | VPCs and subnets
491 | [B19-listVpcs-contract · Define request fixtures for listVpcs](B19.md#b19-listvpcs-contract) | VPCs and subnets
492 | [B19-suggestVpcRange-contract · Define request fixtures for suggestVpcRange](B19.md#b19-suggestvpcrange-contract) | VPCs and subnets
493 | [B19-updateVpc-contract · Define request fixtures for updateVpc](B19.md#b19-updatevpc-contract) | VPCs and subnets
494 | [B20-listVpcShares-contract · Define request fixtures for listVpcShares](B20.md#b20-listvpcshares-contract) | VPC sharing
495 | [B20-shareVpc-contract · Define request fixtures for shareVpc](B20.md#b20-sharevpc-contract) | VPC sharing
496 | [B20-unshareVpc-contract · Define request fixtures for unshareVpc](B20.md#b20-unsharevpc-contract) | VPC sharing
497 | [B21-addSecurityRule-contract · Define request fixtures for addSecurityRule](B21.md#b21-addsecurityrule-contract) | Security groups
498 | [B21-applyPreset-contract · Define request fixtures for applyPreset](B21.md#b21-applypreset-contract) | Security groups
499 | [B21-createSecurityGroup-contract · Define request fixtures for createSecurityGroup](B21.md#b21-createsecuritygroup-contract) | Security groups
500 | [B21-deleteSecurityGroup-contract · Define request fixtures for deleteSecurityGroup](B21.md#b21-deletesecuritygroup-contract) | Security groups
501 | [B21-getSecurityGroup-contract · Define request fixtures for getSecurityGroup](B21.md#b21-getsecuritygroup-contract) | Security groups
502 | [B21-listRulePresets-contract · Define request fixtures for listRulePresets](B21.md#b21-listrulepresets-contract) | Security groups
503 | [B21-listSecurityGroups-contract · Define request fixtures for listSecurityGroups](B21.md#b21-listsecuritygroups-contract) | Security groups
504 | [B21-removeSecurityRule-contract · Define request fixtures for removeSecurityRule](B21.md#b21-removesecurityrule-contract) | Security groups
505 | [B21-updateSecurityGroup-contract · Define request fixtures for updateSecurityGroup](B21.md#b21-updatesecuritygroup-contract) | Security groups
506 | [B22-allocatePublicIp-contract · Define request fixtures for allocatePublicIp](B22.md#b22-allocatepublicip-contract) | Pseudo public IPs
507 | [B22-assignPublicIp-contract · Define request fixtures for assignPublicIp](B22.md#b22-assignpublicip-contract) | Pseudo public IPs
508 | [B22-getPublicIp-contract · Define request fixtures for getPublicIp](B22.md#b22-getpublicip-contract) | Pseudo public IPs
509 | [B22-listPublicIps-contract · Define request fixtures for listPublicIps](B22.md#b22-listpublicips-contract) | Pseudo public IPs
510 | [B22-releasePublicIp-contract · Define request fixtures for releasePublicIp](B22.md#b22-releasepublicip-contract) | Pseudo public IPs
511 | [B22-unassignPublicIp-contract · Define request fixtures for unassignPublicIp](B22.md#b22-unassignpublicip-contract) | Pseudo public IPs
512 | [B23-createDnsRecord-contract · Define request fixtures for createDnsRecord](B23.md#b23-creatednsrecord-contract) | Virtual IPs and DNS
513 | [B23-createVirtualIp-contract · Define request fixtures for createVirtualIp](B23.md#b23-createvirtualip-contract) | Virtual IPs and DNS
514 | [B23-deleteDnsRecord-contract · Define request fixtures for deleteDnsRecord](B23.md#b23-deletednsrecord-contract) | Virtual IPs and DNS
515 | [B23-deleteVirtualIp-contract · Define request fixtures for deleteVirtualIp](B23.md#b23-deletevirtualip-contract) | Virtual IPs and DNS
516 | [B23-getVirtualIp-contract · Define request fixtures for getVirtualIp](B23.md#b23-getvirtualip-contract) | Virtual IPs and DNS
517 | [B23-listDnsRecords-contract · Define request fixtures for listDnsRecords](B23.md#b23-listdnsrecords-contract) | Virtual IPs and DNS
518 | [B23-listVirtualIps-contract · Define request fixtures for listVirtualIps](B23.md#b23-listvirtualips-contract) | Virtual IPs and DNS
519 | [B23-updateDnsRecord-contract · Define request fixtures for updateDnsRecord](B23.md#b23-updatednsrecord-contract) | Virtual IPs and DNS
520 | [B23-updateVirtualIp-contract · Define request fixtures for updateVirtualIp](B23.md#b23-updatevirtualip-contract) | Virtual IPs and DNS
521 | [B24-checkPlacement-contract · Define request fixtures for checkPlacement](B24.md#b24-checkplacement-contract) | Placement
526 | [B12-createJoinToken-handler · Implement createJoinToken](B12.md#b12-createjointoken-handler) | Node enrollment
527 | [B12-createJoinToken-errors · Verify rejected requests for createJoinToken](B12.md#b12-createjointoken-errors) | Node enrollment
528 | [B12-getNode-handler · Implement getNode](B12.md#b12-getnode-handler) | Node enrollment
529 | [B12-getNode-errors · Verify rejected requests for getNode](B12.md#b12-getnode-errors) | Node enrollment
530 | [B12-listNodeInterfaces-handler · Implement listNodeInterfaces](B12.md#b12-listnodeinterfaces-handler) | Node enrollment
531 | [B12-listNodeInterfaces-errors · Verify rejected requests for listNodeInterfaces](B12.md#b12-listnodeinterfaces-errors) | Node enrollment
532 | [B12-listNodes-handler · Implement listNodes](B12.md#b12-listnodes-handler) | Node enrollment
533 | [B12-listNodes-errors · Verify rejected requests for listNodes](B12.md#b12-listnodes-errors) | Node enrollment
534 | [B12-listNodesSummary-handler · Implement listNodesSummary](B12.md#b12-listnodessummary-handler) | Node enrollment
535 | [B12-listNodesSummary-errors · Verify rejected requests for listNodesSummary](B12.md#b12-listnodessummary-errors) | Node enrollment
536 | [B12-removeNode-handler · Implement removeNode](B12.md#b12-removenode-handler) | Node enrollment
537 | [B12-removeNode-errors · Verify rejected requests for removeNode](B12.md#b12-removenode-errors) | Node enrollment
538 | [B12-removeNode-job · Verify job recovery for removeNode](B12.md#b12-removenode-job) | Node enrollment
539 | [B12-updateNode-handler · Implement updateNode](B12.md#b12-updatenode-handler) | Node enrollment
540 | [B12-updateNode-errors · Verify rejected requests for updateNode](B12.md#b12-updatenode-errors) | Node enrollment
541 | [B13-listPoolsSummary-handler · Implement listPoolsSummary](B13.md#b13-listpoolssummary-handler) | Pool configuration
542 | [B13-listPoolsSummary-errors · Verify rejected requests for listPoolsSummary](B13.md#b13-listpoolssummary-errors) | Pool configuration
543 | [B13-listStoragePools-handler · Implement listStoragePools](B13.md#b13-liststoragepools-handler) | Pool configuration
544 | [B13-listStoragePools-errors · Verify rejected requests for listStoragePools](B13.md#b13-liststoragepools-errors) | Pool configuration
545 | [B13-updateStoragePool-handler · Implement updateStoragePool](B13.md#b13-updatestoragepool-handler) | Pool configuration
546 | [B13-updateStoragePool-errors · Verify rejected requests for updateStoragePool](B13.md#b13-updatestoragepool-errors) | Pool configuration
547 | [B17-listDevices-handler · Implement listDevices](B17.md#b17-listdevices-handler) | Device assignment
548 | [B17-listDevices-errors · Verify rejected requests for listDevices](B17.md#b17-listdevices-errors) | Device assignment
549 | [B17-listProjectDevices-handler · Implement listProjectDevices](B17.md#b17-listprojectdevices-handler) | Device assignment
550 | [B17-listProjectDevices-errors · Verify rejected requests for listProjectDevices](B17.md#b17-listprojectdevices-errors) | Device assignment
551 | [B17-updateDevice-handler · Implement updateDevice](B17.md#b17-updatedevice-handler) | Device assignment
552 | [B17-updateDevice-errors · Verify rejected requests for updateDevice](B17.md#b17-updatedevice-errors) | Device assignment
557 | [B15-enableImageRelease-handler · Implement enableImageRelease](B15.md#b15-enableimagerelease-handler) | Image catalog
558 | [B15-enableImageRelease-errors · Verify rejected requests for enableImageRelease](B15.md#b15-enableimagerelease-errors) | Image catalog
559 | [B15-enableImageRelease-job · Verify job recovery for enableImageRelease](B15.md#b15-enableimagerelease-job) | Image catalog
560 | [B15-getImage-handler · Implement getImage](B15.md#b15-getimage-handler) | Image catalog
561 | [B15-getImage-errors · Verify rejected requests for getImage](B15.md#b15-getimage-errors) | Image catalog
562 | [B15-listAdminImages-handler · Implement listAdminImages](B15.md#b15-listadminimages-handler) | Image catalog
563 | [B15-listAdminImages-errors · Verify rejected requests for listAdminImages](B15.md#b15-listadminimages-errors) | Image catalog
564 | [B15-listCatalogReleases-handler · Implement listCatalogReleases](B15.md#b15-listcatalogreleases-handler) | Image catalog
565 | [B15-listCatalogReleases-errors · Verify rejected requests for listCatalogReleases](B15.md#b15-listcatalogreleases-errors) | Image catalog
566 | [B15-listImageDestinations-handler · Implement listImageDestinations](B15.md#b15-listimagedestinations-handler) | Image catalog
567 | [B15-listImageDestinations-errors · Verify rejected requests for listImageDestinations](B15.md#b15-listimagedestinations-errors) | Image catalog
568 | [B15-listImages-handler · Implement listImages](B15.md#b15-listimages-handler) | Image catalog
569 | [B15-listImages-errors · Verify rejected requests for listImages](B15.md#b15-listimages-errors) | Image catalog
570 | [B15-refreshImageCatalog-handler · Implement refreshImageCatalog](B15.md#b15-refreshimagecatalog-handler) | Image catalog
571 | [B15-refreshImageCatalog-errors · Verify rejected requests for refreshImageCatalog](B15.md#b15-refreshimagecatalog-errors) | Image catalog
572 | [B16-createImage-handler · Implement createImage](B16.md#b16-createimage-handler) | Custom image import
573 | [B16-createImage-errors · Verify rejected requests for createImage](B16.md#b16-createimage-errors) | Custom image import
574 | [B16-createImage-job · Verify job recovery for createImage](B16.md#b16-createimage-job) | Custom image import
575 | [B16-deleteImage-handler · Implement deleteImage](B16.md#b16-deleteimage-handler) | Custom image import
576 | [B16-deleteImage-errors · Verify rejected requests for deleteImage](B16.md#b16-deleteimage-errors) | Custom image import
577 | [B16-updateImage-handler · Implement updateImage](B16.md#b16-updateimage-handler) | Custom image import
578 | [B16-updateImage-errors · Verify rejected requests for updateImage](B16.md#b16-updateimage-errors) | Custom image import
579 | [B16-uploadImageFile-handler · Implement uploadImageFile](B16.md#b16-uploadimagefile-handler) | Custom image import
580 | [B16-uploadImageFile-errors · Verify rejected requests for uploadImageFile](B16.md#b16-uploadimagefile-errors) | Custom image import
581 | [B16-uploadImageFile-job · Verify job recovery for uploadImageFile](B16.md#b16-uploadimagefile-job) | Custom image import
582 | [B24-checkPlacement-handler · Implement checkPlacement](B24.md#b24-checkplacement-handler) | Placement
583 | [B24-checkPlacement-errors · Verify rejected requests for checkPlacement](B24.md#b24-checkplacement-errors) | Placement
590 | [B19-createSubnet-handler · Implement createSubnet](B19.md#b19-createsubnet-handler) | VPCs and subnets
591 | [B19-createSubnet-errors · Verify rejected requests for createSubnet](B19.md#b19-createsubnet-errors) | VPCs and subnets
592 | [B19-createVpc-handler · Implement createVpc](B19.md#b19-createvpc-handler) | VPCs and subnets
593 | [B19-createVpc-errors · Verify rejected requests for createVpc](B19.md#b19-createvpc-errors) | VPCs and subnets
594 | [B19-deleteSubnet-handler · Implement deleteSubnet](B19.md#b19-deletesubnet-handler) | VPCs and subnets
595 | [B19-deleteSubnet-errors · Verify rejected requests for deleteSubnet](B19.md#b19-deletesubnet-errors) | VPCs and subnets
596 | [B19-deleteVpc-handler · Implement deleteVpc](B19.md#b19-deletevpc-handler) | VPCs and subnets
597 | [B19-deleteVpc-errors · Verify rejected requests for deleteVpc](B19.md#b19-deletevpc-errors) | VPCs and subnets
598 | [B19-getVpc-handler · Implement getVpc](B19.md#b19-getvpc-handler) | VPCs and subnets
599 | [B19-getVpc-errors · Verify rejected requests for getVpc](B19.md#b19-getvpc-errors) | VPCs and subnets
600 | [B19-listSubnets-handler · Implement listSubnets](B19.md#b19-listsubnets-handler) | VPCs and subnets
601 | [B19-listSubnets-errors · Verify rejected requests for listSubnets](B19.md#b19-listsubnets-errors) | VPCs and subnets
602 | [B19-listVpcs-handler · Implement listVpcs](B19.md#b19-listvpcs-handler) | VPCs and subnets
603 | [B19-listVpcs-errors · Verify rejected requests for listVpcs](B19.md#b19-listvpcs-errors) | VPCs and subnets
604 | [B19-suggestVpcRange-handler · Implement suggestVpcRange](B19.md#b19-suggestvpcrange-handler) | VPCs and subnets
605 | [B19-suggestVpcRange-errors · Verify rejected requests for suggestVpcRange](B19.md#b19-suggestvpcrange-errors) | VPCs and subnets
606 | [B19-updateVpc-handler · Implement updateVpc](B19.md#b19-updatevpc-handler) | VPCs and subnets
607 | [B19-updateVpc-errors · Verify rejected requests for updateVpc](B19.md#b19-updatevpc-errors) | VPCs and subnets
608 | [B20-listVpcShares-handler · Implement listVpcShares](B20.md#b20-listvpcshares-handler) | VPC sharing
609 | [B20-listVpcShares-errors · Verify rejected requests for listVpcShares](B20.md#b20-listvpcshares-errors) | VPC sharing
610 | [B20-shareVpc-handler · Implement shareVpc](B20.md#b20-sharevpc-handler) | VPC sharing
611 | [B20-shareVpc-errors · Verify rejected requests for shareVpc](B20.md#b20-sharevpc-errors) | VPC sharing
612 | [B20-unshareVpc-handler · Implement unshareVpc](B20.md#b20-unsharevpc-handler) | VPC sharing
613 | [B20-unshareVpc-errors · Verify rejected requests for unshareVpc](B20.md#b20-unsharevpc-errors) | VPC sharing
614 | [B21-addSecurityRule-handler · Implement addSecurityRule](B21.md#b21-addsecurityrule-handler) | Security groups
615 | [B21-addSecurityRule-errors · Verify rejected requests for addSecurityRule](B21.md#b21-addsecurityrule-errors) | Security groups
616 | [B21-applyPreset-handler · Implement applyPreset](B21.md#b21-applypreset-handler) | Security groups
617 | [B21-applyPreset-errors · Verify rejected requests for applyPreset](B21.md#b21-applypreset-errors) | Security groups
618 | [B21-createSecurityGroup-handler · Implement createSecurityGroup](B21.md#b21-createsecuritygroup-handler) | Security groups
619 | [B21-createSecurityGroup-errors · Verify rejected requests for createSecurityGroup](B21.md#b21-createsecuritygroup-errors) | Security groups
620 | [B21-deleteSecurityGroup-handler · Implement deleteSecurityGroup](B21.md#b21-deletesecuritygroup-handler) | Security groups
621 | [B21-deleteSecurityGroup-errors · Verify rejected requests for deleteSecurityGroup](B21.md#b21-deletesecuritygroup-errors) | Security groups
622 | [B21-getSecurityGroup-handler · Implement getSecurityGroup](B21.md#b21-getsecuritygroup-handler) | Security groups
623 | [B21-getSecurityGroup-errors · Verify rejected requests for getSecurityGroup](B21.md#b21-getsecuritygroup-errors) | Security groups
624 | [B21-listRulePresets-handler · Implement listRulePresets](B21.md#b21-listrulepresets-handler) | Security groups
625 | [B21-listRulePresets-errors · Verify rejected requests for listRulePresets](B21.md#b21-listrulepresets-errors) | Security groups
626 | [B21-listSecurityGroups-handler · Implement listSecurityGroups](B21.md#b21-listsecuritygroups-handler) | Security groups
627 | [B21-listSecurityGroups-errors · Verify rejected requests for listSecurityGroups](B21.md#b21-listsecuritygroups-errors) | Security groups
628 | [B21-removeSecurityRule-handler · Implement removeSecurityRule](B21.md#b21-removesecurityrule-handler) | Security groups
629 | [B21-removeSecurityRule-errors · Verify rejected requests for removeSecurityRule](B21.md#b21-removesecurityrule-errors) | Security groups
630 | [B21-updateSecurityGroup-handler · Implement updateSecurityGroup](B21.md#b21-updatesecuritygroup-handler) | Security groups
631 | [B21-updateSecurityGroup-errors · Verify rejected requests for updateSecurityGroup](B21.md#b21-updatesecuritygroup-errors) | Security groups
632 | [B22-allocatePublicIp-handler · Implement allocatePublicIp](B22.md#b22-allocatepublicip-handler) | Pseudo public IPs
633 | [B22-allocatePublicIp-errors · Verify rejected requests for allocatePublicIp](B22.md#b22-allocatepublicip-errors) | Pseudo public IPs
634 | [B22-assignPublicIp-handler · Implement assignPublicIp](B22.md#b22-assignpublicip-handler) | Pseudo public IPs
635 | [B22-assignPublicIp-errors · Verify rejected requests for assignPublicIp](B22.md#b22-assignpublicip-errors) | Pseudo public IPs
636 | [B22-getPublicIp-handler · Implement getPublicIp](B22.md#b22-getpublicip-handler) | Pseudo public IPs
637 | [B22-getPublicIp-errors · Verify rejected requests for getPublicIp](B22.md#b22-getpublicip-errors) | Pseudo public IPs
638 | [B22-listPublicIps-handler · Implement listPublicIps](B22.md#b22-listpublicips-handler) | Pseudo public IPs
639 | [B22-listPublicIps-errors · Verify rejected requests for listPublicIps](B22.md#b22-listpublicips-errors) | Pseudo public IPs
640 | [B22-releasePublicIp-handler · Implement releasePublicIp](B22.md#b22-releasepublicip-handler) | Pseudo public IPs
641 | [B22-releasePublicIp-errors · Verify rejected requests for releasePublicIp](B22.md#b22-releasepublicip-errors) | Pseudo public IPs
642 | [B22-unassignPublicIp-handler · Implement unassignPublicIp](B22.md#b22-unassignpublicip-handler) | Pseudo public IPs
643 | [B22-unassignPublicIp-errors · Verify rejected requests for unassignPublicIp](B22.md#b22-unassignpublicip-errors) | Pseudo public IPs
644 | [B23-createDnsRecord-handler · Implement createDnsRecord](B23.md#b23-creatednsrecord-handler) | Virtual IPs and DNS
645 | [B23-createDnsRecord-errors · Verify rejected requests for createDnsRecord](B23.md#b23-creatednsrecord-errors) | Virtual IPs and DNS
646 | [B23-createVirtualIp-handler · Implement createVirtualIp](B23.md#b23-createvirtualip-handler) | Virtual IPs and DNS
647 | [B23-createVirtualIp-errors · Verify rejected requests for createVirtualIp](B23.md#b23-createvirtualip-errors) | Virtual IPs and DNS
648 | [B23-deleteDnsRecord-handler · Implement deleteDnsRecord](B23.md#b23-deletednsrecord-handler) | Virtual IPs and DNS
649 | [B23-deleteDnsRecord-errors · Verify rejected requests for deleteDnsRecord](B23.md#b23-deletednsrecord-errors) | Virtual IPs and DNS
650 | [B23-deleteVirtualIp-handler · Implement deleteVirtualIp](B23.md#b23-deletevirtualip-handler) | Virtual IPs and DNS
651 | [B23-deleteVirtualIp-errors · Verify rejected requests for deleteVirtualIp](B23.md#b23-deletevirtualip-errors) | Virtual IPs and DNS
652 | [B23-getVirtualIp-handler · Implement getVirtualIp](B23.md#b23-getvirtualip-handler) | Virtual IPs and DNS
653 | [B23-getVirtualIp-errors · Verify rejected requests for getVirtualIp](B23.md#b23-getvirtualip-errors) | Virtual IPs and DNS
654 | [B23-listDnsRecords-handler · Implement listDnsRecords](B23.md#b23-listdnsrecords-handler) | Virtual IPs and DNS
655 | [B23-listDnsRecords-errors · Verify rejected requests for listDnsRecords](B23.md#b23-listdnsrecords-errors) | Virtual IPs and DNS
656 | [B23-listVirtualIps-handler · Implement listVirtualIps](B23.md#b23-listvirtualips-handler) | Virtual IPs and DNS
657 | [B23-listVirtualIps-errors · Verify rejected requests for listVirtualIps](B23.md#b23-listvirtualips-errors) | Virtual IPs and DNS
658 | [B23-updateDnsRecord-handler · Implement updateDnsRecord](B23.md#b23-updatednsrecord-handler) | Virtual IPs and DNS
659 | [B23-updateDnsRecord-errors · Verify rejected requests for updateDnsRecord](B23.md#b23-updatednsrecord-errors) | Virtual IPs and DNS
660 | [B23-updateVirtualIp-handler · Implement updateVirtualIp](B23.md#b23-updatevirtualip-handler) | Virtual IPs and DNS
661 | [B23-updateVirtualIp-errors · Verify rejected requests for updateVirtualIp](B23.md#b23-updatevirtualip-errors) | Virtual IPs and DNS
662 | [U12-A3 · Render A3 Nodes](U12.md#u12-a3) | Node enrollment
663 | [I05-A3 · Exercise A3 Nodes](I05.md#i05-a3) | Fleet integration
664 | [U12-A39 · Render A39 Node actions](U12.md#u12-a39) | Node enrollment
665 | [I05-A39 · Exercise A39 Node actions](I05.md#i05-a39) | Fleet integration
666 | [U12-A4 · Render A4 Add node](U12.md#u12-a4) | Node enrollment
667 | [I05-A4 · Exercise A4 Add node](I05.md#i05-a4) | Fleet integration
668 | [U12-A40 · Render A40 Control preferences](U12.md#u12-a40) | Node enrollment
669 | [I05-A40 · Exercise A40 Control preferences](I05.md#i05-a40) | Fleet integration
670 | [U12-A41 · Render A41 Node certificate](U12.md#u12-a41) | Node enrollment
671 | [I05-A41 · Exercise A41 Node certificate](I05.md#i05-a41) | Fleet integration
672 | [U12-A42 · Render A42 Join token expired](U12.md#u12-a42) | Node enrollment
673 | [I05-A42 · Exercise A42 Join token expired](I05.md#i05-a42) | Fleet integration
674 | [U12-A43 · Render A43 Removal progress](U12.md#u12-a43) | Node enrollment
675 | [I05-A43 · Exercise A43 Removal progress](I05.md#i05-a43) | Fleet integration
676 | [U12-A44 · Render A44 Removal blocked](U12.md#u12-a44) | Node enrollment
677 | [I05-A44 · Exercise A44 Removal blocked](I05.md#i05-a44) | Fleet integration
678 | [U12-A5 · Render A5 Node details](U12.md#u12-a5) | Node enrollment
679 | [I05-A5 · Exercise A5 Node details](I05.md#i05-a5) | Fleet integration
680 | [U12-A6 · Render A6 Node down](U12.md#u12-a6) | Node enrollment
681 | [I05-A6 · Exercise A6 Node down](I05.md#i05-a6) | Fleet integration
682 | [U12-A7 · Render A7 Remove node](U12.md#u12-a7) | Node enrollment
683 | [I05-A7 · Exercise A7 Remove node](I05.md#i05-a7) | Fleet integration
684 | [U12-A73 · Render A73 Choose serving interface](U12.md#u12-a73) | Node enrollment
685 | [I05-A73 · Exercise A73 Choose serving interface](I05.md#i05-a73) | Fleet integration
686 | [U12-A74 · Render A74 Interface unavailable](U12.md#u12-a74) | Node enrollment
687 | [I05-A74 · Exercise A74 Interface unavailable](I05.md#i05-a74) | Fleet integration
688 | [U13-A38 · Render A38 Shared storage](U13.md#u13-a38) | Pool configuration
689 | [I05-A38 · Exercise A38 Shared storage](I05.md#i05-a38) | Fleet integration
690 | [U13-A45 · Render A45 Pool actions](U13.md#u13-a45) | Pool configuration
691 | [I05-A45 · Exercise A45 Pool actions](I05.md#i05-a45) | Fleet integration
692 | [U13-A46 · Render A46 Pool thresholds](U13.md#u13-a46) | Pool configuration
693 | [I05-A46 · Exercise A46 Pool thresholds](I05.md#i05-a46) | Fleet integration
694 | [U13-A47 · Render A47 Invalid pool limits](U13.md#u13-a47) | Pool configuration
695 | [I05-A47 · Exercise A47 Invalid pool limits](I05.md#i05-a47) | Fleet integration
696 | [U13-A8 · Render A8 Storage pools](U13.md#u13-a8) | Pool configuration
697 | [I05-A8 · Exercise A8 Storage pools](I05.md#i05-a8) | Fleet integration
698 | [U14-A15 · Render A15 Sizes](U14.md#u14-a15) | Sizes and recipes
699 | [I06-A15 · Exercise A15 Sizes](I06.md#i06-a15) | Catalog integration
700 | [U14-A17 · Render A17 Recipes](U14.md#u14-a17) | Sizes and recipes
701 | [I06-A17 · Exercise A17 Recipes](I06.md#i06-a17) | Catalog integration
702 | [U14-A56 · Render A56 Size actions](U14.md#u14-a56) | Sizes and recipes
703 | [I06-A56 · Exercise A56 Size actions](I06.md#i06-a56) | Catalog integration
704 | [U14-A57 · Render A57 Add size](U14.md#u14-a57) | Sizes and recipes
705 | [I06-A57 · Exercise A57 Add size](I06.md#i06-a57) | Catalog integration
706 | [U14-A58 · Render A58 Edit size](U14.md#u14-a58) | Sizes and recipes
707 | [I06-A58 · Exercise A58 Edit size](I06.md#i06-a58) | Catalog integration
708 | [U14-A59 · Render A59 Remove size](U14.md#u14-a59) | Sizes and recipes
709 | [I06-A59 · Exercise A59 Remove size](I06.md#i06-a59) | Catalog integration
710 | [U14-A60 · Render A60 Add recipe](U14.md#u14-a60) | Sizes and recipes
711 | [I06-A60 · Exercise A60 Add recipe](I06.md#i06-a60) | Catalog integration
712 | [U14-A61 · Render A61 Delete recipe](U14.md#u14-a61) | Sizes and recipes
713 | [I06-A61 · Exercise A61 Delete recipe](I06.md#i06-a61) | Catalog integration
714 | [U15-A16 · Render A16 Images](U15.md#u15-a16) | Image catalog
715 | [I06-A16 · Exercise A16 Images](I06.md#i06-a16) | Catalog integration
716 | [U15-A23 · Render A23 First image](U15.md#u15-a23) | Image catalog
717 | [I06-A23 · Exercise A23 First image](I06.md#i06-a23) | Catalog integration
718 | [U15-A24 · Render A24 Image details](U15.md#u15-a24) | Image catalog
719 | [I06-A24 · Exercise A24 Image details](I06.md#i06-a24) | Catalog integration
720 | [U15-A25 · Render A25 Enable image](U15.md#u15-a25) | Image catalog
721 | [I06-A25 · Exercise A25 Enable image](I06.md#i06-a25) | Catalog integration
722 | [U15-A26 · Render A26 Choose storage](U15.md#u15-a26) | Image catalog
723 | [I06-A26 · Exercise A26 Choose storage](I06.md#i06-a26) | Catalog integration
724 | [U15-A27 · Render A27 Download progress](U15.md#u15-a27) | Image catalog
725 | [I06-A27 · Exercise A27 Download progress](I06.md#i06-a27) | Catalog integration
726 | [U15-A28 · Render A28 Download failed](U15.md#u15-a28) | Image catalog
727 | [I06-A28 · Exercise A28 Download failed](I06.md#i06-a28) | Catalog integration
728 | [U15-A34 · Render A34 Catalog offline](U15.md#u15-a34) | Image catalog
729 | [I06-A34 · Exercise A34 Catalog offline](I06.md#i06-a34) | Catalog integration
730 | [U15-C32 · Render C32 Images](U15.md#u15-c32) | Image catalog
731 | [I06-C32 · Exercise C32 Images](I06.md#i06-c32) | Catalog integration
732 | [U16-A29 · Render A29 Upload image](U16.md#u16-a29) | Custom image import
733 | [I06-A29 · Exercise A29 Upload image](I06.md#i06-a29) | Catalog integration
734 | [U16-A30 · Render A30 Import from URL](U16.md#u16-a30) | Custom image import
735 | [I06-A30 · Exercise A30 Import from URL](I06.md#i06-a30) | Catalog integration
736 | [U16-A31 · Render A31 Disable image](U16.md#u16-a31) | Custom image import
737 | [I06-A31 · Exercise A31 Disable image](I06.md#i06-a31) | Catalog integration
738 | [U16-A32 · Render A32 Image in use](U16.md#u16-a32) | Custom image import
739 | [I06-A32 · Exercise A32 Image in use](I06.md#i06-a32) | Catalog integration
740 | [U16-A33 · Render A33 Delete image](U16.md#u16-a33) | Custom image import
741 | [I06-A33 · Exercise A33 Delete image](I06.md#i06-a33) | Catalog integration
742 | [U16-A35 · Render A35 Image actions](U16.md#u16-a35) | Custom image import
743 | [I06-A35 · Exercise A35 Image actions](I06.md#i06-a35) | Catalog integration
744 | [U16-A36 · Render A36 Import validation](U16.md#u16-a36) | Custom image import
745 | [I06-A36 · Exercise A36 Import validation](I06.md#i06-a36) | Catalog integration
746 | [U16-A37 · Render A37 Custom image](U16.md#u16-a37) | Custom image import
747 | [I06-A37 · Exercise A37 Custom image](I06.md#i06-a37) | Catalog integration
748 | [U17-A18 · Render A18 Devices](U17.md#u17-a18) | Device assignment
749 | [I05-A18 · Exercise A18 Devices](I05.md#i05-a18) | Fleet integration
750 | [U17-A62 · Render A62 Device assignment](U17.md#u17-a62) | Device assignment
751 | [I05-A62 · Exercise A62 Device assignment](I05.md#i05-a62) | Fleet integration
752 | [U17-A63 · Render A63 Device in use](U17.md#u17-a63) | Device assignment
753 | [I05-A63 · Exercise A63 Device in use](I05.md#i05-a63) | Fleet integration
754 | [U17-C33 · Render C33 Devices](U17.md#u17-c33) | Device assignment
755 | [I05-C33 · Exercise C33 Devices](I05.md#i05-c33) | Fleet integration
756 | [I05-flow · Verify Fleet integration](I05.md#i05-flow) | Fleet integration
757 | [U18-A19 · Render A19 Network settings](U18.md#u18-a19) | Reserved ranges and IP pools
758 | [I07-A19 · Exercise A19 Network settings](I07.md#i07-a19) | Networking integration
759 | [U18-A20 · Render A20 Add IP pool](U18.md#u18-a20) | Reserved ranges and IP pools
760 | [I07-A20 · Exercise A20 Add IP pool](I07.md#i07-a20) | Networking integration
761 | [U18-A64 · Render A64 Add reserved range](U18.md#u18-a64) | Reserved ranges and IP pools
762 | [I07-A64 · Exercise A64 Add reserved range](I07.md#i07-a64) | Networking integration
763 | [U18-A65 · Render A65 Range conflict](U18.md#u18-a65) | Reserved ranges and IP pools
764 | [I07-A65 · Exercise A65 Range conflict](I07.md#i07-a65) | Networking integration
765 | [U18-A66 · Render A66 Remove reservation](U18.md#u18-a66) | Reserved ranges and IP pools
766 | [I07-A66 · Exercise A66 Remove reservation](I07.md#i07-a66) | Networking integration
767 | [U18-A67 · Render A67 IP pool actions](U18.md#u18-a67) | Reserved ranges and IP pools
768 | [I07-A67 · Exercise A67 IP pool actions](I07.md#i07-a67) | Networking integration
769 | [U18-A68 · Render A68 Edit IP pool](U18.md#u18-a68) | Reserved ranges and IP pools
770 | [I07-A68 · Exercise A68 Edit IP pool](I07.md#i07-a68) | Networking integration
771 | [U18-A69 · Render A69 Pool in use](U18.md#u18-a69) | Reserved ranges and IP pools
772 | [I07-A69 · Exercise A69 Pool in use](I07.md#i07-a69) | Networking integration
773 | [U19-N1 · Render N1 VPCs](U19.md#u19-n1) | VPCs and subnets
774 | [I07-N1 · Exercise N1 VPCs](I07.md#i07-n1) | Networking integration
775 | [U19-N13 · Render N13 VPC actions](U19.md#u19-n13) | VPCs and subnets
776 | [I07-N13 · Exercise N13 VPC actions](I07.md#i07-n13) | Networking integration
777 | [U19-N14 · Render N14 Add subnet](U19.md#u19-n14) | VPCs and subnets
778 | [I07-N14 · Exercise N14 Add subnet](I07.md#i07-n14) | Networking integration
779 | [U19-N15 · Render N15 Subnet range conflict](U19.md#u19-n15) | VPCs and subnets
780 | [I07-N15 · Exercise N15 Subnet range conflict](I07.md#i07-n15) | Networking integration
781 | [U19-N16 · Render N16 Subnet in use](U19.md#u19-n16) | VPCs and subnets
782 | [I07-N16 · Exercise N16 Subnet in use](I07.md#i07-n16) | Networking integration
783 | [U19-N17 · Render N17 Rename VPC](U19.md#u19-n17) | VPCs and subnets
784 | [I07-N17 · Exercise N17 Rename VPC](I07.md#i07-n17) | Networking integration
785 | [U19-N18 · Render N18 VPC in use](U19.md#u19-n18) | VPCs and subnets
786 | [I07-N18 · Exercise N18 VPC in use](I07.md#i07-n18) | Networking integration
787 | [U19-N19 · Render N19 Delete empty VPC](U19.md#u19-n19) | VPCs and subnets
788 | [I07-N19 · Exercise N19 Delete empty VPC](I07.md#i07-n19) | Networking integration
789 | [U19-N2 · Render N2 Create VPC](U19.md#u19-n2) | VPCs and subnets
790 | [I07-N2 · Exercise N2 Create VPC](I07.md#i07-n2) | Networking integration
791 | [U19-N3 · Render N3 VPC · subnets](U19.md#u19-n3) | VPCs and subnets
792 | [I07-N3 · Exercise N3 VPC · subnets](I07.md#i07-n3) | Networking integration
793 | [U20-N20 · Render N20 Sharing in use](U20.md#u20-n20) | VPC sharing
794 | [I07-N20 · Exercise N20 Sharing in use](I07.md#i07-n20) | Networking integration
795 | [U20-N5 · Render N5 VPC · sharing](U20.md#u20-n5) | VPC sharing
796 | [I07-N5 · Exercise N5 VPC · sharing](I07.md#i07-n5) | Networking integration
797 | [U21-N21 · Render N21 Security group actions](U21.md#u21-n21) | Security groups
798 | [I07-N21 · Exercise N21 Security group actions](I07.md#i07-n21) | Networking integration
799 | [U21-N22 · Render N22 Create security group](U21.md#u21-n22) | Security groups
800 | [I07-N22 · Exercise N22 Create security group](I07.md#i07-n22) | Networking integration
801 | [U21-N23 · Render N23 Rename security group](U21.md#u21-n23) | Security groups
802 | [I07-N23 · Exercise N23 Rename security group](I07.md#i07-n23) | Networking integration
803 | [U21-N24 · Render N24 Remove rule](U21.md#u21-n24) | Security groups
804 | [I07-N24 · Exercise N24 Remove rule](I07.md#i07-n24) | Networking integration
805 | [U21-N25 · Render N25 Group in use](U21.md#u21-n25) | Security groups
806 | [I07-N25 · Exercise N25 Group in use](I07.md#i07-n25) | Networking integration
807 | [U21-N6 · Render N6 Security groups](U21.md#u21-n6) | Security groups
808 | [I07-N6 · Exercise N6 Security groups](I07.md#i07-n6) | Networking integration
809 | [U21-N7 · Render N7 Security group · presets](U21.md#u21-n7) | Security groups
810 | [I07-N7 · Exercise N7 Security group · presets](I07.md#i07-n7) | Networking integration
811 | [U21-N8 · Render N8 Add rule](U21.md#u21-n8) | Security groups
812 | [I07-N8 · Exercise N8 Add rule](I07.md#i07-n8) | Networking integration
813 | [U22-N26 · Render N26 Allocate pseudo public IP](U22.md#u22-n26) | Pseudo public IPs
814 | [I07-N26 · Exercise N26 Allocate pseudo public IP](I07.md#i07-n26) | Networking integration
815 | [U22-N27 · Render N27 Move pseudo public IP](U22.md#u22-n27) | Pseudo public IPs
816 | [I07-N27 · Exercise N27 Move pseudo public IP](I07.md#i07-n27) | Networking integration
817 | [U22-N28 · Render N28 Unassign address](U22.md#u22-n28) | Pseudo public IPs
818 | [I07-N28 · Exercise N28 Unassign address](I07.md#i07-n28) | Networking integration
819 | [U22-N29 · Render N29 Release address](U22.md#u22-n29) | Pseudo public IPs
820 | [I07-N29 · Exercise N29 Release address](I07.md#i07-n29) | Networking integration
821 | [U22-N9 · Render N9 Pseudo public IPs · row menu](U22.md#u22-n9) | Pseudo public IPs
822 | [I07-N9 · Exercise N9 Pseudo public IPs · row menu](I07.md#i07-n9) | Networking integration
823 | [U23-N10 · Render N10 Virtual IPs](U23.md#u23-n10) | Virtual IPs and DNS
824 | [I07-N10 · Exercise N10 Virtual IPs](I07.md#i07-n10) | Networking integration
825 | [U23-N11 · Render N11 DNS records](U23.md#u23-n11) | Virtual IPs and DNS
826 | [I07-N11 · Exercise N11 DNS records](I07.md#i07-n11) | Networking integration
827 | [U23-N12 · Render N12 Add DNS record](U23.md#u23-n12) | Virtual IPs and DNS
828 | [I07-N12 · Exercise N12 Add DNS record](I07.md#i07-n12) | Networking integration
829 | [U23-N30 · Render N30 Allowed Orbs](U23.md#u23-n30) | Virtual IPs and DNS
830 | [I07-N30 · Exercise N30 Allowed Orbs](I07.md#i07-n30) | Networking integration
831 | [U23-N31 · Render N31 Delete virtual IP](U23.md#u23-n31) | Virtual IPs and DNS
832 | [I07-N31 · Exercise N31 Delete virtual IP](I07.md#i07-n31) | Networking integration
833 | [U23-N32 · Render N32 DNS record actions](U23.md#u23-n32) | Virtual IPs and DNS
834 | [I07-N32 · Exercise N32 DNS record actions](I07.md#i07-n32) | Networking integration
835 | [U23-N33 · Render N33 Edit DNS record](U23.md#u23-n33) | Virtual IPs and DNS
836 | [I07-N33 · Exercise N33 Edit DNS record](I07.md#i07-n33) | Networking integration
837 | [U23-N34 · Render N34 Delete DNS record](U23.md#u23-n34) | Virtual IPs and DNS
838 | [I07-N34 · Exercise N34 Delete DNS record](I07.md#i07-n34) | Networking integration
839 | [U23-N35 · Render N35 Automatic DNS record](U23.md#u23-n35) | Virtual IPs and DNS
840 | [I07-N35 · Exercise N35 Automatic DNS record](I07.md#i07-n35) | Networking integration
841 | [I07-flow · Verify Networking integration](I07.md#i07-flow) | Networking integration
842 | [U24-C49 · Render C49 No enabled images](U24.md#u24-c49) | Placement
843 | [I06-C49 · Exercise C49 No enabled images](I06.md#i06-c49) | Catalog integration
844 | [U24-C50 · Render C50 Device unavailable](U24.md#u24-c50) | Placement
845 | [I06-C50 · Exercise C50 Device unavailable](I06.md#i06-c50) | Catalog integration
846 | [I06-flow · Verify Catalog integration](I06.md#i06-flow) | Catalog integration
847 | [R3-demo · Demonstrate v0.3.0](R3.md#r3-demo) | Provisioning prerequisites
848 | [R3-evidence · Check evidence for v0.3.0](R3.md#r3-evidence) | Provisioning prerequisites
849 | [R3-ship · Record approved release v0.3.0](R3.md#r3-ship) | Provisioning prerequisites
