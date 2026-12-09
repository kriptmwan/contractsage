// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract SelfdestructVuln {
    address public owner;

    constructor() {
        owner = msg.sender;
    }

    function kill() public {
        selfdestruct(payable(owner));
    }
}
