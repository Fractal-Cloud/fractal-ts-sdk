/**
 * vsphere_vm.test.ts
 *
 * `VsphereVm` must carry the placement the vSphere agent requires (`cluster`,
 * `datastore`, `datacenter`) and `folder`. Each lands in the Live System
 * payload under the key the agent reads, and a missing required field fails at
 * compile time and at `toLiveSystem`.
 */
import {describe, expect, it} from 'vitest';
import {createFractal} from './core';
import {VirtualMachine} from './components/network_and_compute';
import {VsphereVm} from './offers/network_and_compute';

const environment = {};
const boundedContextId = {id: 'vsphere-vm'};

const vmFractal = () =>
  createFractal({
    id: 'vm-fractal',
    version: {major: 1, minor: 0, patch: 0},
    boundedContextId,
    blueprint: bp => ({vm: bp.add(VirtualMachine({id: 'app-vm'}))}),
    operations: () => ({}),
  });

const vsphere = {
  template: 'tmpl-1nic',
  cluster: 'DC0_C0',
  datastore: 'LocalDS_0',
  datacenter: 'DC0',
};

describe('VsphereVm placement', () => {
  it('sends template, cluster, datastore, datacenter and folder under the agent keys', () => {
    const ls = vmFractal()
      .specialize()
      .toLiveSystem({
        name: 'onprem',
        environment,
        select: {'app-vm': VsphereVm({...vsphere, folder: 'fractal/vms'})},
      });
    const vm = ls.components.find(c => c.id === 'app-vm')!;
    expect(vm.type).toBe('NetworkAndCompute.IaaS.VsphereVm');
    expect(vm.provider).toBe('VMware');
    expect(vm.parameters).toMatchObject({...vsphere, folder: 'fractal/vms'});
  });

  it('leaves folder out when unset', () => {
    const ls = vmFractal()
      .specialize()
      .toLiveSystem({
        name: 'onprem',
        environment,
        select: {'app-vm': VsphereVm(vsphere)},
      });
    const vm = ls.components.find(c => c.id === 'app-vm')!;
    expect(vm.parameters.folder).toBeUndefined();
  });

  it.each(['template', 'cluster', 'datastore', 'datacenter'] as const)(
    'refuses a VM without %s, at compile time and in toLiveSystem',
    key => {
      const config = {...vsphere, [key]: undefined};
      expect(() =>
        vmFractal()
          .specialize()
          .toLiveSystem({
            name: 'onprem',
            environment,
            // @ts-expect-error a required VsphereVm field is missing
            select: {'app-vm': VsphereVm(config)},
          }),
      ).toThrow(new RegExp(`is missing ${key}`));
    },
  );

  it.each(['template', 'cluster', 'datastore', 'datacenter'] as const)(
    'refuses a blank %s',
    key => {
      expect(() =>
        vmFractal()
          .specialize()
          .toLiveSystem({
            name: 'onprem',
            environment,
            select: {'app-vm': VsphereVm({...vsphere, [key]: '  '})},
          }),
      ).toThrow(new RegExp(`is missing ${key}`));
    },
  );

  it('names every missing field in one message; a template-only VM does not compile', () => {
    // @ts-expect-error cluster, datastore and datacenter are required
    const templateOnly = VsphereVm({template: 'tmpl-1nic'});
    expect(templateOnly.provider).toBe('VMware');
    expect(() =>
      vmFractal()
        .specialize()
        .toLiveSystem({
          name: 'onprem',
          environment,
          select: {'app-vm': templateOnly},
        }),
    ).toThrow(/is missing cluster, datastore, datacenter:/);
  });
});
