/**
 * What the vSphere agent (aria-agent-vmware) reads of a `VsphereVm`. The agent
 * publishes no parameter contract, so this type is written by hand from its
 * `VMOfferConfig` (internal/reconciler/offer_config.go).
 */
export type VsphereVmConfig = {
  /** VM template name or path the VM is cloned from. Cannot change on an existing VM. */
  template: string;
  /** Compute cluster name. Cannot change on an existing VM. */
  cluster: string;
  /** Datastore the VM is placed on. Changing it moves the VM (Storage vMotion). */
  datastore: string;
  /**
   * vSphere datacenter name. The agent inherits it from the network of the
   * VM's `VsphereSubnet` dependencies and requires it when the VM has none; the
   * SDK has no `VsphereSubnet` offer, so it is required here. Cannot change on
   * an existing VM.
   */
  datacenter: string;
  /** VM folder path. When unset, the datacenter root. Changing it moves the VM. */
  folder?: string;
  /** Raw cloud-init user-data. Set at creation; cannot change on an existing VM. */
  userData?: string;
};
