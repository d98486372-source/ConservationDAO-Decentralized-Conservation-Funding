/** @format */

import { describe, it, expect, beforeEach } from "vitest";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INSUFFICIENT_FUNDS = 101;
const ERR_INVALID_AMOUNT = 102;
const ERR_INVALID_PROJECT_ID = 103;
const ERR_INVALID_RECIPIENT = 104;
const ERR_ALLOCATION_EXISTS = 105;
const ERR_PROJECT_NOT_APPROVED = 106;
const ERR_AUTHORITY_NOT_SET = 108;
const ERR_INVALID_DESCRIPTION = 112;
const ERR_INVALID_MILESTONE = 113;
const ERR_INVALID_RELEASE_AMOUNT = 115;
const ERR_INVALID_VOTING_CONTRACT = 116;
const ERR_INVALID_AUDIT_CONTRACT = 117;
const ERR_INVALID_CURRENCY = 119;
const ERR_INVALID_LOCATION = 120;

interface Allocation {
  projectId: number;
  amount: number;
  recipient: string;
  timestamp: number;
  status: boolean;
  description: string;
  milestone: number;
  releasedAmount: number;
  currency: string;
  location: string;
}

interface AllocationUpdate {
  updateAmount: number;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class FundAllocatorMock {
  state: {
    totalFunds: number;
    maxAllocations: number;
    authorityContract: string | null;
    votingContract: string | null;
    auditContract: string | null;
    allocationFee: number;
    allocations: Map<number, Allocation>;
    projectApprovals: Map<number, boolean>;
    allocationUpdates: Map<number, AllocationUpdate>;
  } = {
    totalFunds: 0,
    maxAllocations: 100,
    authorityContract: null,
    votingContract: null,
    auditContract: null,
    allocationFee: 500,
    allocations: new Map(),
    projectApprovals: new Map(),
    allocationUpdates: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  contractCaller: string = "ST1TEST";
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      totalFunds: 0,
      maxAllocations: 100,
      authorityContract: null,
      votingContract: null,
      auditContract: null,
      allocationFee: 500,
      allocations: new Map(),
      projectApprovals: new Map(),
      allocationUpdates: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.contractCaller = "ST1TEST";
    this.stxTransfers = [];
  }

  isAuthorized(): boolean {
    return this.state.authorityContract === this.caller;
  }

  setAuthorityContract(contract: string): Result<boolean> {
    if (this.contractCaller !== this.caller)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.authorityContract = contract;
    return { ok: true, value: true };
  }

  setVotingContract(contract: string): Result<boolean> {
    if (!this.isAuthorized()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.votingContract = contract;
    return { ok: true, value: true };
  }

  setAuditContract(contract: string): Result<boolean> {
    if (!this.isAuthorized()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.auditContract = contract;
    return { ok: true, value: true };
  }

  setAllocationFee(fee: number): Result<boolean> {
    if (!this.isAuthorized()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.allocationFee = fee;
    return { ok: true, value: true };
  }

  receiveDonation(amount: number): Result<boolean> {
    this.state.totalFunds += amount;
    this.stxTransfers.push({ amount, from: this.caller, to: "contract" });
    return { ok: true, value: true };
  }

  approveProject(projectId: number): Result<boolean> {
    if (this.state.votingContract !== this.caller)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.projectApprovals.set(projectId, true);
    return { ok: true, value: true };
  }

  allocateFunds(
    projectId: number,
    amount: number,
    recipient: string,
    description: string,
    milestone: number,
    currency: string,
    location: string
  ): Result<number> {
    if (!this.state.authorityContract)
      return { ok: false, value: ERR_AUTHORITY_NOT_SET };
    if (!this.isAuthorized()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (projectId <= 0) return { ok: false, value: ERR_INVALID_PROJECT_ID };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (recipient === this.caller)
      return { ok: false, value: ERR_INVALID_RECIPIENT };
    if (!description || description.length > 200)
      return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (milestone <= 0) return { ok: false, value: ERR_INVALID_MILESTONE };
    if (!["STX", "USD"].includes(currency))
      return { ok: false, value: ERR_INVALID_CURRENCY };
    if (!location || location.length > 100)
      return { ok: false, value: ERR_INVALID_LOCATION };
    if (amount > this.state.totalFunds)
      return { ok: false, value: ERR_INSUFFICIENT_FUNDS };
    if (!this.state.projectApprovals.get(projectId))
      return { ok: false, value: ERR_PROJECT_NOT_APPROVED };
    const nextId = this.state.allocations.size + 1;
    if (this.state.allocations.has(nextId))
      return { ok: false, value: ERR_ALLOCATION_EXISTS };
    this.stxTransfers.push({
      amount: this.state.allocationFee,
      from: "contract",
      to: recipient,
    });
    const allocation: Allocation = {
      projectId,
      amount,
      recipient,
      timestamp: this.blockHeight,
      status: true,
      description,
      milestone,
      releasedAmount: 0,
      currency,
      location,
    };
    this.state.allocations.set(nextId, allocation);
    this.state.totalFunds -= amount;
    return { ok: true, value: nextId };
  }

  releaseMilestoneFunds(
    allocationId: number,
    releaseAmount: number
  ): Result<boolean> {
    const allocation = this.state.allocations.get(allocationId);
    if (!allocation) return { ok: false, value: ERR_INVALID_PROJECT_ID };
    if (this.state.auditContract !== this.caller)
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (releaseAmount > allocation.amount)
      return { ok: false, value: ERR_INVALID_RELEASE_AMOUNT };
    this.stxTransfers.push({
      amount: releaseAmount,
      from: "contract",
      to: allocation.recipient,
    });
    const newReleased = allocation.releasedAmount + releaseAmount;
    const updated: Allocation = { ...allocation, releasedAmount: newReleased };
    if (newReleased >= allocation.amount) {
      updated.status = false;
    }
    this.state.allocations.set(allocationId, updated);
    return { ok: true, value: true };
  }

  updateAllocationAmount(
    allocationId: number,
    newAmount: number
  ): Result<boolean> {
    const allocation = this.state.allocations.get(allocationId);
    if (!allocation) return { ok: false, value: ERR_INVALID_PROJECT_ID };
    if (!this.isAuthorized()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newAmount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (newAmount > this.state.totalFunds)
      return { ok: false, value: ERR_INSUFFICIENT_FUNDS };
    const updated: Allocation = {
      ...allocation,
      amount: newAmount,
      timestamp: this.blockHeight,
    };
    this.state.allocations.set(allocationId, updated);
    this.state.allocationUpdates.set(allocationId, {
      updateAmount: newAmount,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  getTotalFunds(): number {
    return this.state.totalFunds;
  }
}

describe("FundAllocator", () => {
  let contract: FundAllocatorMock;

  beforeEach(() => {
    contract = new FundAllocatorMock();
    contract.reset();
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2AUTH");
    expect(result.ok).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2AUTH");
  });

  it("receives donation successfully", () => {
    const result = contract.receiveDonation(1000);
    expect(result.ok).toBe(true);
    expect(contract.getTotalFunds()).toBe(1000);
  });

  it("approves project successfully", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.caller = "ST2AUTH";
    contract.setVotingContract("ST3VOTE");
    contract.caller = "ST3VOTE";
    const result = contract.approveProject(1);
    expect(result.ok).toBe(true);
    expect(contract.state.projectApprovals.get(1)).toBe(true);
  });

  it("allocates funds successfully", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.caller = "ST2AUTH";
    contract.setVotingContract("ST3VOTE");
    contract.receiveDonation(10000);
    contract.caller = "ST3VOTE";
    contract.approveProject(1);
    contract.caller = "ST2AUTH";
    const result = contract.allocateFunds(
      1,
      5000,
      "ST4RECIP",
      "Project desc",
      1,
      "STX",
      "LocationX"
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
    expect(contract.getTotalFunds()).toBe(5000);
  });

  it("releases milestone funds successfully", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.caller = "ST2AUTH";
    contract.setVotingContract("ST3VOTE");
    contract.setAuditContract("ST5AUDIT");
    contract.receiveDonation(10000);
    contract.caller = "ST3VOTE";
    contract.approveProject(1);
    contract.caller = "ST2AUTH";
    contract.allocateFunds(
      1,
      5000,
      "ST4RECIP",
      "Project desc",
      1,
      "STX",
      "LocationX"
    );
    contract.caller = "ST5AUDIT";
    const result = contract.releaseMilestoneFunds(1, 2000);
    expect(result.ok).toBe(true);
    const allocation = contract.state.allocations.get(1);
    expect(allocation?.releasedAmount).toBe(2000);
  });

  it("updates allocation amount successfully", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.caller = "ST2AUTH";
    contract.setVotingContract("ST3VOTE");
    contract.receiveDonation(10000);
    contract.caller = "ST3VOTE";
    contract.approveProject(1);
    contract.caller = "ST2AUTH";
    contract.allocateFunds(
      1,
      5000,
      "ST4RECIP",
      "Project desc",
      1,
      "STX",
      "LocationX"
    );
    const result = contract.updateAllocationAmount(1, 4000);
    expect(result.ok).toBe(true);
    const allocation = contract.state.allocations.get(1);
    expect(allocation?.amount).toBe(4000);
  });

  it("rejects allocation without authority", () => {
    contract.receiveDonation(10000);
    const result = contract.allocateFunds(
      1,
      5000,
      "ST4RECIP",
      "Project desc",
      1,
      "STX",
      "LocationX"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_SET);
  });

  it("rejects invalid amount in allocation", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.caller = "ST2AUTH";
    contract.receiveDonation(10000);
    const result = contract.allocateFunds(
      1,
      0,
      "ST4RECIP",
      "Project desc",
      1,
      "STX",
      "LocationX"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AMOUNT);
  });

  it("rejects release without audit contract", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.caller = "ST2AUTH";
    contract.setVotingContract("ST3VOTE");
    contract.receiveDonation(10000);
    contract.caller = "ST3VOTE";
    contract.approveProject(1);
    contract.caller = "ST2AUTH";
    contract.allocateFunds(
      1,
      5000,
      "ST4RECIP",
      "Project desc",
      1,
      "STX",
      "LocationX"
    );
    const result = contract.releaseMilestoneFunds(1, 2000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects update by unauthorized", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.caller = "ST2AUTH";
    contract.setVotingContract("ST3VOTE");
    contract.receiveDonation(10000);
    contract.caller = "ST3VOTE";
    contract.approveProject(1);
    contract.caller = "ST2AUTH";
    contract.allocateFunds(
      1,
      5000,
      "ST4RECIP",
      "Project desc",
      1,
      "STX",
      "LocationX"
    );
    contract.caller = "ST6UNAUTH";
    const result = contract.updateAllocationAmount(1, 6000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });
});
