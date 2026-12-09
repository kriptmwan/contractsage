// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract ZeroAddressClean {
    address public treasury;
    address public owner;

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    function setTreasury(address _treasury) public onlyOwner {
        require(_treasury != address(0), "zero address");
        treasury = _treasury;
    }
}
