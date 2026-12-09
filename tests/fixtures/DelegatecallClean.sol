// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract DelegatecallClean {
    address public immutable implementation;

    constructor(address _impl) {
        implementation = _impl;
    }

    function proxyCall(bytes memory data) public {
        (bool ok, ) = implementation.delegatecall(data);
        require(ok, "delegatecall failed");
    }
}
