// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract UncheckedCallClean {
    address public owner;

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    function pay(address target, uint256 amount) public onlyOwner {
        (bool ok, ) = target.call{value: amount}("");
        require(ok, "call failed");
    }
}
