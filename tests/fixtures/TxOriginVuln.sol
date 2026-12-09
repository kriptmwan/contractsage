// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract TxOriginVuln {
    address public owner;

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    function emergencyWithdraw() public onlyOwner {
        require(tx.origin == owner, "not owner");
        payable(owner).transfer(address(this).balance);
    }
}
