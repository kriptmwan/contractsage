// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract SelfdestructClean {
    address public owner;

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    function kill() public onlyOwner {
        selfdestruct(payable(owner));
    }
}
