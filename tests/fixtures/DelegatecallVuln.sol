// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract DelegatecallVuln {
    address public implementation;
    address public owner;

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    function setImplementation(address _impl) public onlyOwner {
        require(_impl != address(0), "zero");
        implementation = _impl;
    }

    function proxyCall(bytes memory data) public {
        (bool ok, ) = implementation.delegatecall(data);
        require(ok, "delegatecall failed");
    }
}
