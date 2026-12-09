// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract WeakRandomClean {
    uint256 public deadline;
    bool public claimed;

    constructor(uint256 _deadline) {
        deadline = _deadline;
    }

    function claim() public {
        require(block.timestamp > deadline, "too early");
        claimed = true;
    }
}
